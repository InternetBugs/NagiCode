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

#[cfg(test)]
mod tests {
    use super::*;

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
}
