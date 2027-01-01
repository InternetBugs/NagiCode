use napi::bindgen_prelude::{Uint32Array, Utf16String};
use napi_derive::napi;

fn valid_count(field: &[u16]) -> bool {
    field == [b'-' as u16]
        || (!field.is_empty()
            && field
                .iter()
                .all(|unit| (b'0' as u16..=b'9' as u16).contains(unit)))
}

// JS slices the original string using UTF-16 offsets, including for paths outside the BMP.
fn records(input: &[u16]) -> impl Iterator<Item = (usize, &[u16])> {
    let mut offset = 0;
    input.split(|&unit| unit == 0).map(move |record| {
        let start = offset;
        offset += record.len() + 1;
        (start, record)
    })
}

// V1 rows are [start, tab1, tab2, pathStart, end].
fn numstat_rows<'a>(mut records: impl Iterator<Item = (usize, &'a [u16])>) -> Vec<u32> {
    let mut rows = Vec::new();
    while let Some((start, record)) = records.next() {
        let mut fields = record.splitn(3, |&unit| unit == b'\t' as u16);
        let (Some(added), Some(deleted), Some(path)) =
            (fields.next(), fields.next(), fields.next())
        else {
            continue;
        };
        if !valid_count(added) || !valid_count(deleted) {
            continue;
        }

        let tab1 = start + added.len();
        let tab2 = tab1 + 1 + deleted.len();
        let (path_start, path) = if path.is_empty() {
            // For a rename or copy, the old and new paths are separate NUL records.
            let Some(destination) = records.nth(1) else {
                break;
            };
            destination
        } else {
            (tab2 + 1, path)
        };
        if !path.is_empty() {
            rows.extend([start, tab1, tab2, path_start, path_start + path.len()].map(|i| i as u32));
        }
    }
    rows
}

#[napi(js_name = "parseNumstatV1", catch_unwind)]
pub fn parse_numstat(input: Utf16String) -> Uint32Array {
    numstat_rows(records(&input)).into()
}

// With --raw --numstat -z, Git writes all raw headers and their paths before the counts.
// A path can itself look like a header or a numstat row, so consume it with its header.
fn review_rows(input: &[u16]) -> Option<(Vec<u32>, Vec<u32>)> {
    let mut records = records(input).peekable();
    let mut raw = Vec::new();
    while let Some(&(start, header)) = records.peek() {
        if !header.starts_with(&[b':' as u16]) {
            break;
        }
        records.next();
        let mut fields = header[1..].split(|&unit| unit == b' ' as u16);
        let old_mode_end = start + 1 + fields.next()?.len();
        let new_mode_end = old_mode_end + 1 + fields.next()?.len();
        let old_oid_end = new_mode_end + 1 + fields.next()?.len();
        let new_oid_end = old_oid_end + 1 + fields.next()?.len();
        let status = fields.next()?;
        if fields.next().is_some() {
            return None;
        }
        let kind = *status.first()?;
        if kind == b'R' as u16 || kind == b'C' as u16 {
            records.next()?;
        }
        let (path_start, path) = records.next()?;
        if path.is_empty() {
            return None;
        }
        raw.extend(
            [
                start,
                old_mode_end,
                new_mode_end,
                old_oid_end,
                new_oid_end,
                start + header.len(),
                path_start,
                path_start + path.len(),
            ]
            .map(|i| i as u32),
        );
    }
    Some((raw, numstat_rows(records)))
}

#[napi(js_name = "parseReviewNumstatV1", catch_unwind)]
pub fn parse_review_numstat(input: Utf16String) -> Option<(Uint32Array, Uint32Array)> {
    let (raw, counts) = review_rows(&input)?;
    Some((raw.into(), counts.into()))
}

// --porcelain=2 -z rows are [valueStart, valueEnd, recordEnd]. Headers keep their
// leading '#'. Only a rename/copy has a second path, after valueEnd's NUL.
fn porcelain_rows(input: &[u16]) -> Option<Vec<u32>> {
    let mut rows = Vec::new();
    let mut records = records(input);
    while let Some((start, record)) = records.next() {
        if start == input.len() {
            break;
        }
        let kind = u8::try_from(*record.first()?).ok()?;
        let fields = match kind {
            b'#' => 0,
            b'?' | b'!' => 1,
            b'1' => 8,
            b'2' => 9,
            b'u' => 10,
            _ => return None,
        };
        if fields > 0 && record.get(1) != Some(&(b' ' as u16)) {
            return None;
        }
        let mut value = 0;
        for _ in 0..fields {
            value += record[value..]
                .iter()
                .position(|&unit| unit == b' ' as u16)?
                + 1;
        }
        if value == record.len() {
            return None;
        }
        let end = start + record.len();
        let record_end = if kind == b'2' {
            let (old_start, old_path) = records.next()?;
            if old_path.is_empty() {
                return None;
            }
            old_start + old_path.len()
        } else {
            end
        };
        rows.extend([start + value, end, record_end].map(|i| i as u32));
    }
    Some(rows)
}

#[napi(js_name = "parsePorcelainV2", catch_unwind)]
pub fn parse_porcelain_v2(input: Utf16String) -> Option<Uint32Array> {
    porcelain_rows(&input).map(Into::into)
}

// Ranges exclude NULs. A range ending at the chunk length continues in the next chunk.
// The caller handles any leading fragment so tag-like bytes in a path stay part of the path.
fn flagged_index_ranges(input: &[u8], first_only: bool, skipped_only: bool) -> Vec<u32> {
    let mut ranges = Vec::new();
    let mut start = 0;
    for end in memchr::memchr_iter(0, input).chain(std::iter::once(input.len())) {
        let Some(&tag) = input.get(start) else {
            break;
        };
        if matches!(tag, b'S' | b's') || (!skipped_only && tag.is_ascii_lowercase()) {
            ranges.extend([start as u32, end as u32]);
            if first_only {
                break;
            }
        }
        start = end + 1;
    }
    ranges
}

#[napi(js_name = "flaggedIndexRangesV1", catch_unwind)]
pub fn index_flags(chunk: &[u8], first_only: bool, skipped_only: bool) -> Uint32Array {
    flagged_index_ranges(chunk, first_only, skipped_only).into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn index_flags_only_match_tags_and_include_an_unfinished_entry() {
        let input = b"H src/hidden\0h a\nb\0S skip/\0H s\0s \xff";
        let ranges = flagged_index_ranges(input, false, false);
        let [first, first_end, second, second_end, last, end] = ranges[..] else {
            panic!("expected three flagged entries");
        };
        assert_eq!(&input[first as usize..first_end as usize], b"h a\nb");
        assert_eq!(&input[second as usize..second_end as usize], b"S skip/");
        assert_eq!(&input[last as usize..end as usize], b"s \xff");
        assert_eq!(end as usize, input.len());
        assert_eq!(flagged_index_ranges(input, true, false), [first, first_end]);
        assert_eq!(flagged_index_ranges(input, false, true), &ranges[2..]);
    }

    #[test]
    fn raw_paths_cannot_be_mistaken_for_stats_or_headers() {
        let input = [
            ":100644 100755 0123 4567 R095",
            "1\t2\told",
            ":renamed 🐈",
            ":100644 100644 4567 89ab M",
            "3\t4\tfile",
            "7\t8\t",
            "1\t2\told",
            ":renamed 🐈",
            "-\t-\t3\t4\tfile",
            "",
        ]
        .join("\0")
        .encode_utf16()
        .collect::<Vec<_>>();
        let (raw, counts) = review_rows(&input).unwrap();
        let text = |start: u32, end: u32| {
            String::from_utf16(&input[start as usize..end as usize]).unwrap()
        };
        assert_eq!(raw.len(), 16);
        assert_eq!(counts.len(), 10);
        assert_eq!(text(raw[4] + 1, raw[5]), "R095");
        assert_eq!(text(raw[6], raw[7]), ":renamed 🐈");
        assert_eq!(text(counts[2] + 2, counts[3] - 1), "1\t2\told");
        assert_eq!(text(counts[3], counts[4]), ":renamed 🐈");
        assert_eq!(text(raw[14], raw[15]), "3\t4\tfile");
        assert_eq!(text(counts[8], counts[9]), "3\t4\tfile");
    }

    #[test]
    fn rename_sources_are_paths_even_when_they_look_like_branch_headers() {
        let input = [
            "# branch.head main",
            "2 R. N... 100644 100644 100644 ab cd R100  new name",
            "# branch.head old",
            "u UU N... 100644 100644 100644 100644 ab cd ef conflict",
            "? untracked",
            "",
        ]
        .join("\0")
        .encode_utf16()
        .collect::<Vec<_>>();
        let rows = porcelain_rows(&input).unwrap();
        let text = |start: u32, end: u32| {
            String::from_utf16(&input[start as usize..end as usize]).unwrap()
        };
        assert_eq!(rows.len(), 12);
        assert_eq!(text(rows[0], rows[1]), "# branch.head main");
        assert_eq!(text(rows[3], rows[4]), " new name");
        assert_eq!(text(rows[4] + 1, rows[5]), "# branch.head old");
        assert_eq!(text(rows[6], rows[7]), "conflict");
        assert_eq!(text(rows[9], rows[10]), "untracked");
        assert!(porcelain_rows(&input[..rows[4] as usize]).is_none());
    }
}
