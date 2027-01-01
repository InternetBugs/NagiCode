use imara_diff::{Algorithm, Diff, InternedInput, TokenSource};
use napi::bindgen_prelude::{Uint32Array, Utf16String};
use napi_derive::napi;

const KIND_COMMON: u32 = 0;
const KIND_ADDED: u32 = 1;
const KIND_REMOVED: u32 = 2;

// A line keeps its trailing `\n`, so a final line without one stays a distinct token,
// matching jsdiff's line tokenizer.
#[derive(Clone, Copy)]
struct LineTokens<'a>(&'a [u16]);

impl<'a> Iterator for LineTokens<'a> {
    type Item = &'a [u16];

    fn next(&mut self) -> Option<Self::Item> {
        if self.0.is_empty() {
            return None;
        }
        let len = self
            .0
            .iter()
            .position(|&unit| unit == 0x0A)
            .map_or(self.0.len(), |index| index + 1);
        let (line, rest) = self.0.split_at(len);
        self.0 = rest;
        Some(line)
    }
}

impl<'a> TokenSource for LineTokens<'a> {
    type Token = &'a [u16];
    type Tokenizer = Self;

    fn tokenize(&self) -> Self::Tokenizer {
        *self
    }

    fn estimate_tokens(&self) -> u32 {
        (self.0.len() / 32).min(u32::MAX as usize) as u32
    }
}

fn push_run(runs: &mut Vec<u32>, kind: u32, count: u32) {
    if count == 0 {
        return;
    }
    if let Some(last) = runs.len().checked_sub(2) {
        if runs[last] == kind {
            runs[last + 1] += count;
            return;
        }
    }
    runs.extend([kind, count]);
}

// Returns flat [kind, count, ...] runs over the line tokens so JS can slice the original
// strings without copying lines back through Node-API. `None` when the minimal edit
// distance exceeds `max_edits`, which is the bail-out jsdiff's maxEditLength describes.
#[napi(js_name = "lineDiffRunsV1", catch_unwind)]
pub fn line_diff_runs(
    before: Utf16String,
    after: Utf16String,
    max_edits: u32,
) -> Option<Uint32Array> {
    let before: &[u16] = &before;
    let after: &[u16] = &after;
    let input = InternedInput::new(LineTokens(before), LineTokens(after));
    let before_lines = input.before.len() as u32;
    let after_lines = input.after.len() as u32;
    // Heuristic Myers can report a larger edit distance than the true minimum, which
    // would make the `max_edits` bail-out disagree with jsdiff.
    let diff = Diff::compute(Algorithm::MyersMinimal, &input);
    let edits = diff.count_additions() + diff.count_removals();
    if edits > max_edits {
        return None;
    }

    let mut runs = Vec::new();
    let mut old_pos = 0u32;
    let mut new_pos = 0u32;
    for hunk in diff.hunks() {
        let common = hunk.before.start - old_pos;
        assert_eq!(common, hunk.after.start - new_pos);
        push_run(&mut runs, KIND_COMMON, common);
        push_run(&mut runs, KIND_REMOVED, hunk.before.len() as u32);
        push_run(&mut runs, KIND_ADDED, hunk.after.len() as u32);
        old_pos = hunk.before.end;
        new_pos = hunk.after.end;
    }
    assert_eq!(before_lines - old_pos, after_lines - new_pos);
    push_run(&mut runs, KIND_COMMON, before_lines - old_pos);
    Some(runs.into())
}
