use napi::bindgen_prelude::{Uint32Array, Utf16String};
use napi_derive::napi;

fn valid_count(field: &[u16]) -> bool {
    field == [b'-' as u16]
        || (!field.is_empty()
            && field
                .iter()
                .all(|unit| (b'0' as u16..=b'9' as u16).contains(unit)))
}

// Return UTF-16 offsets in one array so JS can slice the original string without
// copying paths back through Node-API. V1 rows are [start, tab1, tab2, pathStart, end].
#[napi(js_name = "parseNumstatV1", catch_unwind)]
pub fn parse_numstat(input: Utf16String) -> Uint32Array {
    let mut rows = Vec::new();
    let mut offset = 0;
    let mut records = input.split(|&unit| unit == 0).map(|record| {
        let start = offset;
        offset += record.len() + 1;
        (start, record)
    });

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
    rows.into()
}
