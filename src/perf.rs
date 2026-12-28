use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Instant;
use serde::Serialize;
use windows::Win32::Foundation::{CloseHandle, FILETIME};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};
use windows::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
};

#[derive(Debug, Clone, Serialize)]
pub struct ProcessEntry {
    pub pid: u32,
    pub name: String,
    pub kind: String, // "browser" | "ui" | "engine" | "site"
    pub memory_bytes: u64,
    pub cpu_pct: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct PerfSnapshot {
    pub browser_bytes: u64,
    pub ui_bytes: u64,
    pub engine_bytes: u64,
    pub sites_bytes: u64,
    pub total_bytes: u64,
    pub browser_cpu_pct: f32,
    pub total_cpu_pct: f32,
    pub engine_count: u32,
    pub site_count: u32,
    pub total_procs: u32,
    pub startup_secs: f32,
    pub processes: Vec<ProcessEntry>,
}

struct CpuSample {
    cpu_100ns: u64,
    at: Instant,
}

pub struct PerfMonitor {
    start_instant: Instant,
    startup_secs: Mutex<f32>,
    prev_cpu: Mutex<HashMap<u32, CpuSample>>,
    num_cpus: f32,
}

impl PerfMonitor {
    pub fn new(start_instant: Instant) -> Self {
        let num_cpus = std::thread::available_parallelism()
            .map(|n| n.get() as f32)
            .unwrap_or(1.0)
            .max(1.0);
        Self {
            start_instant,
            startup_secs: Mutex::new(0.0),
            prev_cpu: Mutex::new(HashMap::new()),
            num_cpus,
        }
    }

    pub fn mark_started(&self) {
        if let Ok(mut s) = self.startup_secs.lock() {
            if *s <= 0.0 {
                *s = self.start_instant.elapsed().as_secs_f32().max(0.05);
            }
        }
    }

    pub fn snapshot(&self, has_web_tabs: usize) -> PerfSnapshot {
        let root_pid = std::process::id();
        let all = enum_processes();
        let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
        let mut names: HashMap<u32, String> = HashMap::new();
        for (pid, ppid, name) in &all {
            children.entry(*ppid).or_default().push(*pid);
            names.insert(*pid, name.clone());
        }

        // BFS from root_pid to capture STRYX + all its msedgewebview2.exe descendants
        let mut tree: Vec<u32> = Vec::new();
        let mut stack = vec![root_pid];
        while let Some(pid) = stack.pop() {
            if tree.contains(&pid) {
                continue;
            }
            tree.push(pid);
            if let Some(ch) = children.get(&pid) {
                for &c in ch {
                    stack.push(c);
                }
            }
        }

        let now = Instant::now();
        let mut prev_map = self.prev_cpu.lock().unwrap_or_else(|e| e.into_inner());
        let mut seen = Vec::with_capacity(tree.len());
        let mut procs = Vec::new();
        let mut browser_bytes = 0u64;
        let mut ui_bytes = 0u64;
        let mut engine_bytes = 0u64;
        let mut sites_bytes = 0u64;
        let mut browser_cpu = 0.0f32;
        let mut total_cpu = 0.0f32;
        let mut engine_count = 0u32;
        let mut site_count = 0u32;

        // Classify WebView2 processes cleanly by size/role order
        let mut wv_items: Vec<(u32, String, u64, f32)> = Vec::new();

        for pid in tree {
            seen.push(pid);
            let mem = query_private_bytes(pid);
            let cpu_time = query_cpu_100ns(pid);
            let cpu_pct = if let Some(prev) = prev_map.get(&pid) {
                let dt_100ns = now.duration_since(prev.at).as_secs_f64() * 10_000_000.0;
                if dt_100ns > 1000.0 && cpu_time >= prev.cpu_100ns {
                    let delta = (cpu_time - prev.cpu_100ns) as f64;
                    ((delta / dt_100ns) * 100.0 / self.num_cpus as f64).clamp(0.0, 100.0) as f32
                } else {
                    0.0
                }
            } else {
                0.0
            };
            prev_map.insert(pid, CpuSample { cpu_100ns: cpu_time, at: now });

            let raw_name = names.get(&pid).cloned().unwrap_or_else(|| "process".into());
            if pid == root_pid {
                browser_bytes += mem;
                browser_cpu += cpu_pct;
                total_cpu += cpu_pct;
                procs.push(ProcessEntry {
                    pid,
                    name: "STRYX (Rust)".into(),
                    kind: "browser".into(),
                    memory_bytes: mem,
                    cpu_pct,
                });
            } else {
                total_cpu += cpu_pct;
                wv_items.push((pid, raw_name, mem, cpu_pct));
            }
        }

        // Remove stale PIDs
        prev_map.retain(|k, _| seen.contains(k));

        // Sort WebView2 children by memory descending and label accurately:
        // When real web tabs are open, the largest renderer processes belong to those web tabs
        // (e.g. YouTube Music / video players), NEVER mislabeled as "Interface STRYX"!
        wv_items.sort_by(|a, b| b.2.cmp(&a.2));
        let mut ui_assigned = false;
        let mut gpu_assigned = false;
        let mut main_assigned = false;
        for (pid, raw_name, mem, cpu_pct) in wv_items.into_iter() {
            let is_wv = raw_name.to_lowercase().contains("webview2") || raw_name.to_lowercase().contains("msedge");
            let (label, kind) = if !is_wv {
                (raw_name, "engine")
            } else if has_web_tabs > 0 && (site_count as usize) < has_web_tabs && mem > 60 * 1024 * 1024 {
                sites_bytes += mem;
                site_count += 1;
                (format!("Onglet web #{site_count}"), "site")
            } else if !gpu_assigned && mem > 80 * 1024 * 1024 {
                gpu_assigned = true;
                engine_bytes += mem;
                engine_count += 1;
                ("Graphismes (GPU)".into(), "engine")
            } else if !main_assigned && mem > 40 * 1024 * 1024 {
                main_assigned = true;
                engine_bytes += mem;
                engine_count += 1;
                ("Processus principal WebView2".into(), "engine")
            } else if !ui_assigned {
                ui_assigned = true;
                ui_bytes += mem;
                ("Interface STRYX".into(), "ui")
            } else if has_web_tabs > 0 && (site_count as usize) < has_web_tabs {
                sites_bytes += mem;
                site_count += 1;
                (format!("Onglet web #{site_count}"), "site")
            } else {
                engine_bytes += mem;
                engine_count += 1;
                (format!("Service WebView2 #{engine_count}"), "engine")
            };
            procs.push(ProcessEntry {
                pid,
                name: label,
                kind: kind.into(),
                memory_bytes: mem,
                cpu_pct,
            });
        }

        procs.sort_by(|a, b| b.memory_bytes.cmp(&a.memory_bytes));
        let total_bytes = browser_bytes + ui_bytes + engine_bytes + sites_bytes;
        let total_procs = procs.len() as u32;

        PerfSnapshot {
            browser_bytes,
            ui_bytes,
            engine_bytes,
            sites_bytes,
            total_bytes,
            browser_cpu_pct: browser_cpu,
            total_cpu_pct: total_cpu.min(100.0),
            engine_count,
            site_count,
            total_procs,
            startup_secs: self.startup_secs.lock().map(|s| *s).unwrap_or(0.0),
            processes: procs,
        }
    }
}

fn enum_processes() -> Vec<(u32, u32, String)> {
    let mut out = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return out;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                out.push((entry.th32ProcessID, entry.th32ParentProcessID, name));
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    out
}

fn query_private_bytes(pid: u32) -> u64 {
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return 0;
        };
        let mut pmc = PROCESS_MEMORY_COUNTERS_EX::default();
        let cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
        let ok = GetProcessMemoryInfo(handle, &mut pmc as *mut _ as *mut _, cb);
        let _ = CloseHandle(handle);
        if ok.is_ok() {
            if pmc.PrivateUsage > 0 {
                pmc.PrivateUsage as u64
            } else {
                pmc.WorkingSetSize as u64
            }
        } else {
            0
        }
    }
}

fn filetime_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

fn query_cpu_100ns(pid: u32) -> u64 {
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return 0;
        };
        let mut creation = FILETIME::default();
        let mut exit = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();
        let ok = GetProcessTimes(handle, &mut creation, &mut exit, &mut kernel, &mut user);
        let _ = CloseHandle(handle);
        if ok.is_ok() {
            filetime_to_u64(kernel) + filetime_to_u64(user)
        } else {
            0
        }
    }
}

