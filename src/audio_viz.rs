use crate::tabs::UserEvent;
use std::f32::consts::PI;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tao::event_loop::EventLoopProxy;
use windows::core::{Error, Result};
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::Media::Audio::{
    eConsole, eRender, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
    IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator, WAVEFORMATEX,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    CoUninitialize,
};

pub const SPECTRUM_BANDS: usize = 24;
const FFT_SIZE: usize = 512;
const WAVE_FORMAT_IEEE_FLOAT_TAG: u16 = 3;
const WAVE_FORMAT_EXTENSIBLE_TAG: u16 = 0xFFFE;

static VIZ_ACTIVE: AtomicBool = AtomicBool::new(false);
static VIZ_STARTED: OnceLock<()> = OnceLock::new();

#[derive(Debug, Clone)]
pub struct AudioSpectrumFrame {
    pub bands: [f32; SPECTRUM_BANDS],
    pub bass: f32,
    pub mid: f32,
    pub high: f32,
}

/// Enable or pause WASAPI loopback capture so hidden tabs use zero CPU.
pub fn set_active(active: bool) {
    VIZ_ACTIVE.store(active, Ordering::Relaxed);
}

/// Starts the background WASAPI loopback thread once for the browser process.
pub fn start_wasapi_visualizer(proxy: EventLoopProxy<UserEvent>) {
    if VIZ_STARTED.set(()).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("stryx-wasapi-viz".into())
        .spawn(move || loop {
            if !VIZ_ACTIVE.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }
            if run_loopback_session(&proxy).is_err() {
                std::thread::sleep(Duration::from_millis(900));
            }
        })
        .ok();
}

/// Pure Goertzel-free radix-2 iterative Cooley-Tukey FFT on real windowed samples.
fn fft_radix2(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2usize;
    while len <= n {
        let ang = -2.0 * PI / (len as f32);
        let wlen_r = ang.cos();
        let wlen_i = ang.sin();
        let half = len / 2;
        let mut start = 0;
        while start < n {
            let mut wr = 1.0f32;
            let mut wi = 0.0f32;
            for k in 0..half {
                let u_r = re[start + k];
                let u_i = im[start + k];
                let v_r = re[start + k + half] * wr - im[start + k + half] * wi;
                let v_i = re[start + k + half] * wi + im[start + k + half] * wr;
                re[start + k] = u_r + v_r;
                im[start + k] = u_i + v_i;
                re[start + k + half] = u_r - v_r;
                im[start + k + half] = u_i - v_i;
                let nxt_r = wr * wlen_r - wi * wlen_i;
                wi = wr * wlen_i + wi * wlen_r;
                wr = nxt_r;
            }
            start += len;
        }
        len <<= 1;
    }
}

/// Converts a 512-sample mono ring buffer into 24 perceptually scaled spectrum bands (0..1).
pub fn compute_spectrum(samples: &[f32; FFT_SIZE], sample_rate: f32) -> AudioSpectrumFrame {
    let mut re = [0.0f32; FFT_SIZE];
    let mut im = [0.0f32; FFT_SIZE];
    for i in 0..FFT_SIZE {
        let w = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos());
        re[i] = samples[i] * w;
    }
    fft_radix2(&mut re, &mut im);

    let max_bin = FFT_SIZE / 2;
    let bin_hz = sample_rate / FFT_SIZE as f32;
    let f_min = 42.0f32;
    let f_max = (sample_rate * 0.42).min(14_000.0).max(2000.0);
    let log_ratio = (f_max / f_min).ln();

    let mut bands = [0.0f32; SPECTRUM_BANDS];
    for b in 0..SPECTRUM_BANDS {
        let f0 = f_min * (log_ratio * b as f32 / SPECTRUM_BANDS as f32).exp();
        let f1 = f_min * (log_ratio * (b + 1) as f32 / SPECTRUM_BANDS as f32).exp();
        let i0 = ((f0 / bin_hz).floor() as usize).clamp(1, max_bin - 1);
        let i1 = ((f1 / bin_hz).ceil() as usize).clamp(i0 + 1, max_bin);
        let mut sum = 0.0f32;
        let mut peak = 0.0f32;
        let count = (i1 - i0).max(1) as f32;
        for k in i0..i1 {
            let mag = (re[k] * re[k] + im[k] * im[k]).sqrt() / (FFT_SIZE as f32 * 0.25);
            sum += mag;
            if mag > peak {
                peak = mag;
            }
        }
        // Slight high-frequency tilt compensation so trebles breathe cleanly alongside bass
        let tilt = 1.0 + (b as f32 / SPECTRUM_BANDS as f32) * 1.45;
        let raw = (sum / count * 0.55 + peak * 0.45) * tilt;
        // Smooth dB-like compression mapped strictly into [0, 1]
        let db = 20.0 * (raw + 1e-6).log10();
        let norm = ((db + 48.0) / 38.0).clamp(0.0, 1.0);
        bands[b] = norm * norm * (3.0 - 2.0 * norm);
    }

    let bass = bands[0..5].iter().sum::<f32>() / 5.0;
    let mid = bands[5..14].iter().sum::<f32>() / 9.0;
    let high = bands[14..24].iter().sum::<f32>() / 10.0;
    AudioSpectrumFrame {
        bands,
        bass,
        mid,
        high,
    }
}

fn is_ieee_float_format(fmt: &WAVEFORMATEX) -> bool {
    if fmt.wFormatTag == WAVE_FORMAT_IEEE_FLOAT_TAG {
        return true;
    }
    if fmt.wFormatTag == WAVE_FORMAT_EXTENSIBLE_TAG && fmt.cbSize >= 22 {
        unsafe {
            let ext_ptr = (fmt as *const WAVEFORMATEX as *const u8).add(std::mem::size_of::<WAVEFORMATEX>());
            // SubFormat GUID starts at offset 6 after Samples(2) + ChannelMask(4)
            let data1 = u32::from_le_bytes([
                *ext_ptr.add(6),
                *ext_ptr.add(7),
                *ext_ptr.add(8),
                *ext_ptr.add(9),
            ]);
            return data1 == 0x0000_0003; // KSDATAFORMAT_SUBTYPE_IEEE_FLOAT
        }
    }
    false
}

fn run_loopback_session(proxy: &EventLoopProxy<UserEvent>) -> Result<()> {
    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let did_init = hr.is_ok();
    let res = (|| -> Result<()> {
        unsafe {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
            let fmt_ptr = client.GetMixFormat()?;
            if fmt_ptr.is_null() {
                return Err(Error::from_hresult(E_FAIL));
            }
            struct FmtGuard(*mut WAVEFORMATEX);
            impl Drop for FmtGuard {
                fn drop(&mut self) {
                    unsafe { CoTaskMemFree(Some(self.0 as *const _)) };
                }
            }
            let _fmt_guard = FmtGuard(fmt_ptr);

            let fmt = *fmt_ptr;
            let sample_rate = fmt.nSamplesPerSec.max(8000) as f32;
            let channels = fmt.nChannels.max(1) as usize;
            let bits = fmt.wBitsPerSample;
            let is_float = is_ieee_float_format(&fmt) && bits == 32;

            client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                300_000, // 30ms buffer
                0,
                fmt_ptr,
                None,
            )?;
            let capture: IAudioCaptureClient = client.GetService()?;
            client.Start()?;

            let mut ring = [0.0f32; FFT_SIZE];
            let mut ring_pos = 0usize;
            let mut smoothed = [0.0f32; SPECTRUM_BANDS];
            let mut last_emit = Instant::now();
            let mut had_signal = false;

            while VIZ_ACTIVE.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(24));
                loop {
                    let pkt = capture.GetNextPacketSize().unwrap_or(0);
                    if pkt == 0 {
                        break;
                    }
                    let mut data_ptr = std::ptr::null_mut::<u8>();
                    let mut frames = 0u32;
                    let mut flags = 0u32;
                    if capture
                        .GetBuffer(&mut data_ptr, &mut frames, &mut flags, None, None)
                        .is_err()
                    {
                        break;
                    }
                    let silent = (flags & 0x2) != 0 || data_ptr.is_null();
                    if silent {
                        for _ in 0..frames.min(FFT_SIZE as u32) {
                            ring[ring_pos] = 0.0;
                            ring_pos = (ring_pos + 1) % FFT_SIZE;
                        }
                    } else if is_float {
                        let floats = std::slice::from_raw_parts(
                            data_ptr as *const f32,
                            frames as usize * channels,
                        );
                        for f in 0..frames as usize {
                            let mut acc = 0.0f32;
                            for ch in 0..channels {
                                acc += floats[f * channels + ch];
                            }
                            ring[ring_pos] = (acc / channels as f32).clamp(-1.0, 1.0);
                            ring_pos = (ring_pos + 1) % FFT_SIZE;
                        }
                    } else if bits == 16 {
                        let pcm = std::slice::from_raw_parts(
                            data_ptr as *const i16,
                            frames as usize * channels,
                        );
                        for f in 0..frames as usize {
                            let mut acc = 0.0f32;
                            for ch in 0..channels {
                                acc += pcm[f * channels + ch] as f32 / 32768.0;
                            }
                            ring[ring_pos] = (acc / channels as f32).clamp(-1.0, 1.0);
                            ring_pos = (ring_pos + 1) % FFT_SIZE;
                        }
                    }
                    let _ = capture.ReleaseBuffer(frames);
                }

                if last_emit.elapsed() >= Duration::from_millis(32) {
                    last_emit = Instant::now();
                    let mut ordered = [0.0f32; FFT_SIZE];
                    for i in 0..FFT_SIZE {
                        ordered[i] = ring[(ring_pos + i) % FFT_SIZE];
                    }
                    let raw = compute_spectrum(&ordered, sample_rate);
                    let mut max_val = 0.0f32;
                    for i in 0..SPECTRUM_BANDS {
                        let target = raw.bands[i];
                        let alpha = if target > smoothed[i] { 0.48 } else { 0.20 };
                        smoothed[i] += (target - smoothed[i]) * alpha;
                        if smoothed[i] < 0.004 {
                            smoothed[i] = 0.0;
                        }
                        if smoothed[i] > max_val {
                            max_val = smoothed[i];
                        }
                    }
                    if max_val > 0.006 || had_signal {
                        had_signal = max_val > 0.006;
                        let frame = AudioSpectrumFrame {
                            bands: smoothed,
                            bass: smoothed[0..5].iter().sum::<f32>() / 5.0,
                            mid: smoothed[5..14].iter().sum::<f32>() / 9.0,
                            high: smoothed[14..24].iter().sum::<f32>() / 10.0,
                        };
                        if proxy.send_event(UserEvent::AudioSpectrum(frame)).is_err() {
                            break;
                        }
                    }
                }
            }

            let _ = client.Stop();
            Ok(())
        }
    })();
    if did_init {
        unsafe { CoUninitialize() };
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fft_detects_silence_and_sine_wave_energy() {
        let silent = [0.0f32; FFT_SIZE];
        let s_out = compute_spectrum(&silent, 48_000.0);
        assert!(s_out.bass < 0.01 && s_out.mid < 0.01 && s_out.high < 0.01);

        let mut tone = [0.0f32; FFT_SIZE];
        for i in 0..FFT_SIZE {
            tone[i] = (2.0 * PI * 120.0 * i as f32 / 48_000.0).sin() * 0.8;
        }
        let t_out = compute_spectrum(&tone, 48_000.0);
        assert!(t_out.bass > 0.25, "expected real bass energy, got {}", t_out.bass);
        assert!(t_out.bass > t_out.high, "120Hz tone should dominate bass over highs");
    }
}
