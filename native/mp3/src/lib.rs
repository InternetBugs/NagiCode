use napi::bindgen_prelude::{Int16Array, Uint8Array};
use napi_derive::napi;
use rusty_mp3::header::FrameHeader;
use rusty_mp3::{Mp3Encode, encoder_header};

// The analysis filterbank and decoder delays add up to a fixed number of samples; flushing
// enough zero frames to cover them keeps the tail of the last input frame from being cut off.
const CODEC_DELAY_SAMPLES: usize = 1057;

fn invalid(reason: impl Into<String>) -> napi::Error {
    napi::Error::from_reason(reason.into())
}

/// Streaming MP3 encoder: input may arrive in arbitrary chunk sizes, while output is emitted
/// frame by frame as soon as a complete frame of samples is available.
#[napi]
pub struct Mp3EncoderV1 {
    encoder: Mp3Encode,
    header: FrameHeader,
    channels: usize,
    samples_per_frame: usize,
    pending: Vec<i16>,
    encoded_frames: usize,
    flushed: bool,
}

#[napi]
impl Mp3EncoderV1 {
    #[napi(constructor)]
    pub fn new(sample_rate: u32, channels: u16, bitrate_kbps: u32) -> napi::Result<Self> {
        if channels != 1 && channels != 2 {
            return Err(invalid("MP3 encoding supports one or two channels."));
        }
        let header = encoder_header(sample_rate, channels, bitrate_kbps)
            .map_err(|error| invalid(error.to_string()))?;
        let samples_per_frame = header.version.samples_per_frame();
        Ok(Self {
            encoder: Mp3Encode::new(),
            header,
            channels: channels as usize,
            samples_per_frame,
            pending: Vec::with_capacity(samples_per_frame * channels as usize),
            encoded_frames: 0,
            flushed: false,
        })
    }

    #[napi]
    pub fn push(&mut self, samples: Int16Array) -> napi::Result<Uint8Array> {
        if self.flushed {
            return Err(invalid("The MP3 encoder has already been flushed."));
        }
        let input: &[i16] = &samples;
        let frame_samples = self.samples_per_frame * self.channels;
        let mut out = Vec::new();
        let mut offset = 0usize;

        if !self.pending.is_empty() {
            let take = (frame_samples - self.pending.len()).min(input.len());
            self.pending.extend_from_slice(&input[..take]);
            offset = take;
            if self.pending.len() == frame_samples {
                let frame = std::mem::take(&mut self.pending);
                let result = self.encode_frame(&frame, &mut out);
                self.pending = frame;
                self.pending.clear();
                result?;
            }
        }
        while input.len() - offset >= frame_samples {
            self.encode_frame(&input[offset..offset + frame_samples], &mut out)?;
            offset += frame_samples;
        }
        if offset < input.len() {
            self.pending.extend_from_slice(&input[offset..]);
        }
        Ok(out.into())
    }

    #[napi]
    pub fn flush(&mut self) -> napi::Result<Uint8Array> {
        if self.flushed {
            return Ok(Vec::new().into());
        }
        self.flushed = true;
        let mut out = Vec::new();
        let frame_samples = self.samples_per_frame * self.channels;
        if !self.pending.is_empty() {
            let mut frame = std::mem::take(&mut self.pending);
            frame.resize(frame_samples, 0);
            self.encode_frame(&frame, &mut out)?;
        }
        if self.encoded_frames > 0 {
            let silence = vec![0i16; frame_samples];
            let flush_frames = CODEC_DELAY_SAMPLES.div_ceil(self.samples_per_frame);
            for _ in 0..flush_frames {
                self.encode_frame(&silence, &mut out)?;
            }
        }
        Ok(out.into())
    }
}

impl Mp3EncoderV1 {
    fn encode_frame(&mut self, interleaved: &[i16], out: &mut Vec<u8>) -> napi::Result<()> {
        let mut channels: Vec<Vec<f32>> =
            vec![Vec::with_capacity(self.samples_per_frame); self.channels];
        for frame in 0..self.samples_per_frame {
            for channel in 0..self.channels {
                let sample = interleaved[frame * self.channels + channel];
                channels[channel].push(f32::from(sample) / 32768.0);
            }
        }
        let encoded = self
            .encoder
            .encode_frame(&self.header, &channels, None)
            .map_err(|error| invalid(error.to_string()))?;
        out.extend_from_slice(&encoded);
        self.encoded_frames += 1;
        Ok(())
    }
}
