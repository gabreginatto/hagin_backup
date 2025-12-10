#!/usr/bin/env python3
"""
Generate library.json from raw_metadata.json
Extracts unique series and audio files for the Library tab feature.
"""

import json
import re
from collections import defaultdict
from pathlib import Path

def extract_series_from_filename(filename: str) -> str:
    """
    Extract series name from filename.
    Examples:
    - "Kenneth E Hagin - Now Faith Is - 01 - Part 01 A116.mp3" -> "Now Faith Is"
    - "01 Spiritology - The Spirit of Man - Kenneth E Hagin.mp3" -> "Spiritology"
    - "1976 Meetings - 03 - 1976 06 22.mp3" -> "1976 Meetings"
    """
    # Remove extension
    name = re.sub(r'\.[^.]+$', '', filename)

    # Pattern 1: "Kenneth E Hagin - SERIES NAME - ##..."
    match = re.match(r'^Kenneth E Hagin\s*-\s*([^-]+)', name, re.IGNORECASE)
    if match:
        series = match.group(1).strip()
        # Remove trailing "Series" word if present
        series = re.sub(r'\s+Series$', '', series, flags=re.IGNORECASE)
        return series

    # Pattern 2: "## SERIES NAME - ..." (starts with number)
    match = re.match(r'^\d+\s+([^-]+)', name)
    if match:
        series = match.group(1).strip()
        # Clean up - take first part before any dash
        if ' - ' in series:
            series = series.split(' - ')[0].strip()
        return series

    # Pattern 3: "SERIES NAME - ## - ..." (generic with dash-number pattern)
    match = re.match(r'^([^-]+)\s*-\s*\d+', name)
    if match:
        return match.group(1).strip()

    # Fallback: use first part before dash
    if ' - ' in name:
        return name.split(' - ')[0].strip()

    return "Miscellaneous"


def extract_title_from_filename(filename: str, series: str) -> str:
    """
    Extract a human-readable title from the filename.
    """
    # Remove extension
    name = re.sub(r'\.[^.]+$', '', filename)

    # Remove "Kenneth E Hagin - " prefix
    name = re.sub(r'^Kenneth E Hagin\s*-\s*', '', name, flags=re.IGNORECASE)

    # Remove series name from the beginning
    if name.lower().startswith(series.lower()):
        name = name[len(series):].strip()
        name = re.sub(r'^[\s-]+', '', name)  # Remove leading dashes/spaces

    # Try to extract part number and title
    # Pattern: "## - Title" or "## Title"
    match = re.match(r'^(\d+)\s*-?\s*(.*)$', name)
    if match:
        part_num = int(match.group(1))
        rest = match.group(2).strip()
        # Clean up trailing codes like "A116"
        rest = re.sub(r'\s+[A-Z]\d+$', '', rest)
        if rest:
            return f"Part {part_num} - {rest}"
        return f"Part {part_num}"

    # Clean up trailing codes
    name = re.sub(r'\s+[A-Z]\d+$', '', name)

    return name if name else "Full Teaching"


def main():
    script_dir = Path(__file__).parent
    data_dir = script_dir.parent / 'data'
    output_dir = script_dir.parent.parent / 'frontend' / 'public'

    print(f"Loading raw_metadata.json from {data_dir}...")

    with open(data_dir / 'raw_metadata.json', 'r', encoding='utf-8') as f:
        metadata = json.load(f)

    print(f"Loaded {len(metadata)} segments")

    # Extract unique files and their series
    library = defaultdict(list)
    seen_files = set()

    for item in metadata:
        file_name = item.get('file_name', '')
        if not file_name or file_name in seen_files:
            continue

        seen_files.add(file_name)

        # Extract series from filename since metadata doesn't have it
        series = extract_series_from_filename(file_name)
        title = extract_title_from_filename(file_name, series)

        # Store intro text for summary generation (first segment)
        intro_text = item.get('text', '')[:500]

        library[series].append({
            'file': file_name,
            'title': title,
            'introText': intro_text
        })

    print(f"Found {len(seen_files)} unique audio files in {len(library)} series")

    # Sort series alphabetically, files by title (natural sort)
    def natural_sort_key(item):
        # Extract numbers from title for natural sorting
        parts = re.split(r'(\d+)', item['title'])
        return [int(p) if p.isdigit() else p.lower() for p in parts]

    output = {
        'series': [
            {
                'name': series,
                'audioCount': len(files),
                'files': sorted(files, key=natural_sort_key)
            }
            for series, files in sorted(library.items(), key=lambda x: x[0].lower())
        ],
        'totalSeries': len(library),
        'totalFiles': len(seen_files)
    }

    # Ensure output directory exists
    output_dir.mkdir(parents=True, exist_ok=True)
    output_path = output_dir / 'library.json'

    print(f"Writing library.json to {output_path}...")

    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(output, f, indent=2, ensure_ascii=False)

    print(f"Done! Generated library.json with {output['totalSeries']} series and {output['totalFiles']} files")

    # Print some stats
    print("\nTop 15 series by file count:")
    sorted_series = sorted(output['series'], key=lambda x: x['audioCount'], reverse=True)
    for s in sorted_series[:15]:
        print(f"  {s['name']}: {s['audioCount']} files")

    print("\nSample entries from first series:")
    if output['series']:
        first_series = output['series'][0]
        print(f"  Series: {first_series['name']}")
        for f in first_series['files'][:3]:
            print(f"    - {f['title']}")


if __name__ == '__main__':
    main()
