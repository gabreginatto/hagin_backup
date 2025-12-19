#!/usr/bin/env python3
"""
Tag library series with years, topics, and guest speakers.
"""

import json
import re

# Guest speakers (not Kenneth E. Hagin)
GUEST_SPEAKERS = [
    "Charles Cowan",
    "Craig Hagin",
    "Keith Butler",
    "Keith Moore",
    "Kenneth Copeland",
    "Kenneth W Hagin",
    "Lynette Hagin",
    "Mac Hammond",
    "Mark Hankins",
    "Marvin Yoder",
    "Oral Roberts",
    "Oretha Hagin",
    "Pat Harrison",
    "Phil and Fern Halverson",
    "Phillip Goudeaux",
    "Reggie Scarborough",
    "Roy Hicks",
    "Scott Webb",
    "Tony Cooke",
]

# Topic keywords
TOPIC_KEYWORDS = {
    "Healing": ["heal", "health", "sickness", "disease", "doctor"],
    "Faith": ["faith", "believe", "believing"],
    "Prayer": ["pray", "prayer", "intercession"],
    "Holy Spirit": ["holy spirit", "tongue", "anoint", "spirit", "spiritual", "gift of", "gifts of"],
    "Authority": ["authority", "name of jesus", "blood", "power", "demon", "devil"],
    "Love": ["love"],
    "Prophecy": ["prophecy", "prophetic", "prophet"],
    "Events": ["campmeeting", "seminar", "crusade", "winter bible"],
}

def extract_year(name: str) -> str | None:
    """Extract year from series name."""
    match = re.search(r'\b(19[0-9]{2}|20[0-9]{2})\b', name)
    return match.group(1) if match else None

def extract_guest(name: str) -> str | None:
    """Check if series is by a guest speaker."""
    for guest in GUEST_SPEAKERS:
        if name.lower().startswith(guest.lower()):
            return guest
    return None

def extract_topics(name: str) -> list[str]:
    """Extract topics from series name based on keywords."""
    topics = []
    name_lower = name.lower()

    for topic, keywords in TOPIC_KEYWORDS.items():
        for keyword in keywords:
            if keyword in name_lower:
                if topic not in topics:
                    topics.append(topic)
                break

    return topics

def main():
    # Load library data
    with open("../frontend/public/library.json", "r") as f:
        library = json.load(f)

    # Collect all unique values
    all_years = set()
    all_topics = set()
    all_guests = set()

    # Tag each series
    for series in library["series"]:
        name = series["name"]

        # Extract year
        year = extract_year(name)
        if year:
            series["year"] = year
            all_years.add(year)

        # Extract guest
        guest = extract_guest(name)
        if guest:
            series["guest"] = guest
            all_guests.add(guest)

        # Extract topics
        topics = extract_topics(name)
        if topics:
            series["topics"] = topics
            all_topics.update(topics)

    # Add metadata
    library["filters"] = {
        "years": sorted(list(all_years)),
        "topics": sorted(list(all_topics)),
        "guests": sorted(list(all_guests)),
    }

    # Save tagged library
    with open("../frontend/public/library.json", "w") as f:
        json.dump(library, f, indent=2)

    print(f"Tagged {len(library['series'])} series")
    print(f"Years: {len(all_years)} - {sorted(all_years)}")
    print(f"Topics: {len(all_topics)} - {sorted(all_topics)}")
    print(f"Guests: {len(all_guests)} - {sorted(all_guests)}")

    # Stats
    has_year = sum(1 for s in library["series"] if "year" in s)
    has_topic = sum(1 for s in library["series"] if "topics" in s)
    has_guest = sum(1 for s in library["series"] if "guest" in s)
    print(f"\nSeries with year: {has_year}")
    print(f"Series with topics: {has_topic}")
    print(f"Series with guest: {has_guest}")

if __name__ == "__main__":
    main()
