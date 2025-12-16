#!/usr/bin/env python3
"""
Normalizes scripture references into searchable chapter-level IDs.
E.g., "John 3:16" → "John_3", "1 Peter 2:24" → "1 Pet_2"

Outputs:
1. Updates enriched_metadata_final.json with scripture_ids array
2. Generates scripture_stats.json for frontend drawer UI
"""

import json
import re
from pathlib import Path
from collections import defaultdict

# =============================================================================
# CONFIGURATION
# =============================================================================

SCRIPT_DIR = Path(__file__).parent
ENRICHED_PATH = SCRIPT_DIR.parent.parent / "enriched" / "enriched_metadata_final.json"
STATS_OUTPUT = SCRIPT_DIR.parent.parent / "enriched" / "scripture_stats.json"

# =============================================================================
# BOOK NAME MAPPING (Rosetta Stone)
# Maps all variations to frontend abbreviations from mockData.ts
# =============================================================================

BOOK_MAP = {
    # ----- OLD TESTAMENT (39 books) -----
    "genesis": "Gen", "gen": "Gen",
    "exodus": "Exod", "exod": "Exod", "exo": "Exod",
    "leviticus": "Lev", "lev": "Lev",
    "numbers": "Num", "num": "Num",
    "deuteronomy": "Deut", "deut": "Deut", "deu": "Deut",
    "joshua": "Josh", "josh": "Josh", "jos": "Josh",
    "judges": "Judg", "judg": "Judg", "jdg": "Judg",
    "ruth": "Ruth",
    "1 samuel": "1 Sam", "1samuel": "1 Sam", "1 sam": "1 Sam", "1sam": "1 Sam", "first samuel": "1 Sam", "1st samuel": "1 Sam",
    "2 samuel": "2 Sam", "2samuel": "2 Sam", "2 sam": "2 Sam", "2sam": "2 Sam", "second samuel": "2 Sam", "2nd samuel": "2 Sam",
    "1 kings": "1 Kgs", "1kings": "1 Kgs", "1 kgs": "1 Kgs", "1kgs": "1 Kgs", "first kings": "1 Kgs", "1st kings": "1 Kgs",
    "2 kings": "2 Kgs", "2kings": "2 Kgs", "2 kgs": "2 Kgs", "2kgs": "2 Kgs", "second kings": "2 Kgs", "2nd kings": "2 Kgs",
    "1 chronicles": "1 Chr", "1chronicles": "1 Chr", "1 chr": "1 Chr", "1chr": "1 Chr", "first chronicles": "1 Chr", "1st chronicles": "1 Chr",
    "2 chronicles": "2 Chr", "2chronicles": "2 Chr", "2 chr": "2 Chr", "2chr": "2 Chr", "second chronicles": "2 Chr", "2nd chronicles": "2 Chr",
    "ezra": "Ezra",
    "nehemiah": "Neh", "neh": "Neh",
    "esther": "Esth", "esth": "Esth",
    "job": "Job",
    "psalms": "Ps", "psalm": "Ps", "ps": "Ps", "psa": "Ps",
    "proverbs": "Prov", "prov": "Prov", "pro": "Prov",
    "ecclesiastes": "Eccl", "eccl": "Eccl", "ecc": "Eccl",
    "song of solomon": "Song", "song of songs": "Song", "song": "Song", "sos": "Song", "canticles": "Song",
    "isaiah": "Isa", "isa": "Isa",
    "jeremiah": "Jer", "jer": "Jer",
    "lamentations": "Lam", "lam": "Lam",
    "ezekiel": "Ezek", "ezek": "Ezek", "eze": "Ezek",
    "daniel": "Dan", "dan": "Dan",
    "hosea": "Hos", "hos": "Hos",
    "joel": "Joel",
    "amos": "Amos",
    "obadiah": "Obad", "obad": "Obad",
    "jonah": "Jonah", "jon": "Jonah",
    "micah": "Mic", "mic": "Mic",
    "nahum": "Nah", "nah": "Nah",
    "habakkuk": "Hab", "hab": "Hab",
    "zephaniah": "Zeph", "zeph": "Zeph",
    "haggai": "Hag", "hag": "Hag",
    "zechariah": "Zech", "zech": "Zech", "zec": "Zech",
    "malachi": "Mal", "mal": "Mal",

    # ----- NEW TESTAMENT (27 books) -----
    "matthew": "Matt", "matt": "Matt", "mat": "Matt",
    "mark": "Mark", "mrk": "Mark",
    "luke": "Luke", "luk": "Luke",
    "john": "John", "joh": "John", "jn": "John",
    "acts": "Acts", "acts of the apostles": "Acts",
    "romans": "Rom", "rom": "Rom",
    "1 corinthians": "1 Cor", "1corinthians": "1 Cor", "1 cor": "1 Cor", "1cor": "1 Cor", "first corinthians": "1 Cor", "1st corinthians": "1 Cor",
    "2 corinthians": "2 Cor", "2corinthians": "2 Cor", "2 cor": "2 Cor", "2cor": "2 Cor", "second corinthians": "2 Cor", "2nd corinthians": "2 Cor",
    "galatians": "Gal", "gal": "Gal",
    "ephesians": "Eph", "eph": "Eph",
    "philippians": "Phil", "phil": "Phil", "php": "Phil",
    "colossians": "Col", "col": "Col",
    "1 thessalonians": "1 Thess", "1thessalonians": "1 Thess", "1 thess": "1 Thess", "1thess": "1 Thess", "first thessalonians": "1 Thess", "1st thessalonians": "1 Thess",
    "2 thessalonians": "2 Thess", "2thessalonians": "2 Thess", "2 thess": "2 Thess", "2thess": "2 Thess", "second thessalonians": "2 Thess", "2nd thessalonians": "2 Thess",
    "1 timothy": "1 Tim", "1timothy": "1 Tim", "1 tim": "1 Tim", "1tim": "1 Tim", "first timothy": "1 Tim", "1st timothy": "1 Tim",
    "2 timothy": "2 Tim", "2timothy": "2 Tim", "2 tim": "2 Tim", "2tim": "2 Tim", "second timothy": "2 Tim", "2nd timothy": "2 Tim",
    "titus": "Titus",
    "philemon": "Phlm", "phlm": "Phlm", "phm": "Phlm",
    "hebrews": "Heb", "heb": "Heb",
    "james": "Jas", "jas": "Jas",
    "1 peter": "1 Pet", "1peter": "1 Pet", "1 pet": "1 Pet", "1pet": "1 Pet", "first peter": "1 Pet", "1st peter": "1 Pet",
    "2 peter": "2 Pet", "2peter": "2 Pet", "2 pet": "2 Pet", "2pet": "2 Pet", "second peter": "2 Pet", "2nd peter": "2 Pet",
    "1 john": "1 John", "1john": "1 John", "first john": "1 John", "1st john": "1 John",
    "2 john": "2 John", "2john": "2 John", "second john": "2 John", "2nd john": "2 John",
    "3 john": "3 John", "3john": "3 John", "third john": "3 John", "3rd john": "3 John",
    "jude": "Jude",
    "revelation": "Rev", "rev": "Rev", "revelations": "Rev",
}

# Chapter counts for validation (from mockData.ts)
CHAPTER_COUNTS = {
    "Gen": 50, "Exod": 40, "Lev": 27, "Num": 36, "Deut": 34,
    "Josh": 24, "Judg": 21, "Ruth": 4, "1 Sam": 31, "2 Sam": 24,
    "1 Kgs": 22, "2 Kgs": 25, "1 Chr": 29, "2 Chr": 36,
    "Ezra": 10, "Neh": 13, "Esth": 10, "Job": 42, "Ps": 150,
    "Prov": 31, "Eccl": 12, "Song": 8, "Isa": 66, "Jer": 52,
    "Lam": 5, "Ezek": 48, "Dan": 12, "Hos": 14, "Joel": 3,
    "Amos": 9, "Obad": 1, "Jonah": 4, "Mic": 7, "Nah": 3,
    "Hab": 3, "Zeph": 3, "Hag": 2, "Zech": 14, "Mal": 4,
    "Matt": 28, "Mark": 16, "Luke": 24, "John": 21, "Acts": 28,
    "Rom": 16, "1 Cor": 16, "2 Cor": 13, "Gal": 6, "Eph": 6,
    "Phil": 4, "Col": 4, "1 Thess": 5, "2 Thess": 3,
    "1 Tim": 6, "2 Tim": 4, "Titus": 3, "Phlm": 1, "Heb": 13,
    "Jas": 5, "1 Pet": 5, "2 Pet": 3, "1 John": 5, "2 John": 1,
    "3 John": 1, "Jude": 1, "Rev": 22,
}

# =============================================================================
# PARSER
# =============================================================================

def parse_reference(ref_text: str) -> tuple[str, int] | None:
    """
    Parse scripture reference into (abbreviation, chapter).

    Examples:
        "John 3:16" → ("John", 3)
        "1 Peter 2:24" → ("1 Pet", 2)
        "Mark 5" → ("Mark", 5)
        "Mark 11:23-24" → ("Mark", 11)
        "50th Psalm" → ("Ps", 50)
        "Hebrews 13.8" → ("Heb", 13)
        "Isaiah" → None (no chapter)

    Returns None if parsing fails or no chapter found.
    """
    if not ref_text:
        return None

    clean = ref_text.lower().strip()

    # Handle ordinal patterns like "50th Psalm", "91st Psalm"
    ordinal_match = re.match(r'(\d+)(?:st|nd|rd|th)\s+(.+)', clean)
    if ordinal_match:
        chapter = int(ordinal_match.group(1))
        book_part = ordinal_match.group(2).strip()
        if book_part in BOOK_MAP:
            abbrev = BOOK_MAP[book_part]
            if chapter <= CHAPTER_COUNTS.get(abbrev, 999):
                return (abbrev, chapter)
        return None

    # Split into book name and chapter/verse parts
    # Handle numbered books (1/2/3 prefix) specially
    numbered_match = re.match(r'^([123])\s*([a-z]+)', clean)
    if numbered_match:
        num_prefix = numbered_match.group(1)
        book_name = numbered_match.group(2)
        full_book = f"{num_prefix} {book_name}"
        rest = clean[len(numbered_match.group(0)):].strip()
    else:
        # Regular book name - extract alphabetic part
        # "John 3:16" → book="john", rest=" 3:16"
        # "Proverbs 20:27" → book="proverbs", rest=" 20:27"
        match = re.match(r'^([a-z][a-z\s]*[a-z])(?:\s|[:\.]|$)', clean)
        if not match:
            # Try single word book
            match = re.match(r'^([a-z]+)', clean)
            if not match:
                return None

        full_book = match.group(1).strip()
        rest = clean[match.end(1):].strip()

    # Look up book abbreviation
    abbrev = None

    # Try the full book name first
    if full_book in BOOK_MAP:
        abbrev = BOOK_MAP[full_book]
    else:
        # Try progressively shorter prefixes for multi-word books
        words = full_book.split()
        for i in range(len(words), 0, -1):
            candidate = ' '.join(words[:i])
            if candidate in BOOK_MAP:
                abbrev = BOOK_MAP[candidate]
                # Add remaining words back to rest
                remaining = ' '.join(words[i:])
                if remaining:
                    rest = remaining + ' ' + rest
                break

    if not abbrev:
        return None

    # Extract chapter number from rest
    # Handle both ":" and "." as separators: "3:16", "13.8", " 5"
    chapter_match = re.search(r'(\d+)', rest)
    if not chapter_match:
        # No chapter found (book only reference like "Isaiah")
        return None

    chapter = int(chapter_match.group(1))

    # Validate chapter number
    max_chapters = CHAPTER_COUNTS.get(abbrev, 999)
    if chapter > max_chapters or chapter < 1:
        return None

    return (abbrev, chapter)


def main():
    print("=" * 60)
    print("SCRIPTURE NORMALIZATION PIPELINE")
    print("=" * 60)

    # Load enriched metadata
    print(f"\nLoading {ENRICHED_PATH}...")
    with open(ENRICHED_PATH, 'r') as f:
        segments = json.load(f)
    print(f"Loaded {len(segments):,} segments")

    # Stats container: { "John": { "3": 45, "14": 67 } }
    stats = defaultdict(lambda: defaultdict(int))

    # Tracking
    segments_with_refs = 0
    segments_stamped = 0
    total_refs_processed = 0
    failed_refs = []

    print("\nNormalizing scripture references...")

    for seg_id, seg in segments.items():
        raw_refs = seg.get("scripture_refs", [])
        if not raw_refs:
            seg["scripture_ids"] = []
            continue

        segments_with_refs += 1
        valid_ids = set()

        for ref in raw_refs:
            total_refs_processed += 1
            parsed = parse_reference(ref)

            if parsed:
                abbrev, chapter = parsed
                scripture_id = f"{abbrev}_{chapter}"
                valid_ids.add(scripture_id)
                stats[abbrev][str(chapter)] += 1
            else:
                # Track failed parses (but only unique ones)
                if ref not in [f[0] for f in failed_refs[:100]]:
                    failed_refs.append((ref, seg_id))

        # Stamp the segment
        seg["scripture_ids"] = sorted(list(valid_ids))
        if valid_ids:
            segments_stamped += 1

    # Save updated metadata
    print(f"\nSaving updated metadata to {ENRICHED_PATH}...")
    with open(ENRICHED_PATH, 'w') as f:
        json.dump(segments, f, indent=2)

    # Save stats for frontend
    final_stats = {book: dict(chapters) for book, chapters in stats.items()}
    print(f"Saving scripture stats to {STATS_OUTPUT}...")
    with open(STATS_OUTPUT, 'w') as f:
        json.dump(final_stats, f, indent=2)

    # Print summary
    print("\n" + "=" * 60)
    print("RESULTS")
    print("=" * 60)
    print(f"Total segments: {len(segments):,}")
    print(f"Segments with scripture_refs: {segments_with_refs:,}")
    print(f"Segments stamped with scripture_ids: {segments_stamped:,}")
    print(f"Coverage: {segments_stamped / segments_with_refs * 100:.1f}%" if segments_with_refs > 0 else "N/A")
    print(f"Total refs processed: {total_refs_processed:,}")
    print(f"Unique books found: {len(stats)}")

    # Top books by segment count
    print("\n--- Top 15 Books by Segment Count ---")
    book_totals = [(book, sum(chapters.values())) for book, chapters in stats.items()]
    book_totals.sort(key=lambda x: x[1], reverse=True)
    for book, count in book_totals[:15]:
        print(f"  {book}: {count:,}")

    # Top chapters
    print("\n--- Top 15 Chapters ---")
    all_chapters = []
    for book, chapters in stats.items():
        for chap, count in chapters.items():
            all_chapters.append((f"{book}_{chap}", count))
    all_chapters.sort(key=lambda x: x[1], reverse=True)
    for chap_id, count in all_chapters[:15]:
        print(f"  {chap_id}: {count:,}")

    # Show some failed parses for debugging
    if failed_refs:
        print(f"\n--- Sample Failed Parses ({len(failed_refs)} total) ---")
        for ref, seg_id in failed_refs[:20]:
            print(f"  '{ref}'")


if __name__ == "__main__":
    main()
