#!/usr/bin/env python3
"""
Creates ~20 Master Condition Clusters for type-ahead search autocomplete.
Each cluster groups synonyms/variations that should all match the same concept.

Layer 1: 10 Parent Categories (drawer buttons)
Layer 2: ~20 Master Clusters (type-ahead suggestions) <- THIS SCRIPT

Safety feature: Prints "Top 20 Unmapped Conditions" to catch missed categories.
"""

import json
import re
from pathlib import Path
from collections import defaultdict

# =============================================================================
# CONFIGURATION
# =============================================================================

CONDITIONS_CSV = Path(__file__).parent / "all_conditions.csv"
OUTPUT_DIR = Path(__file__).parent
ENRICHED_PATH = Path(__file__).parent.parent.parent / "enriched" / "enriched_metadata_final.json"

# =============================================================================
# MASTER CLUSTERS - Each cluster has a display name and keyword patterns
# =============================================================================

MASTER_CLUSTERS = {
    # ----- PHYSICAL HEALING -----
    "cancer": {
        "display_name": "Cancer",
        "parent_category": "Cancer & Terminal Illness",
        "keywords": ["cancer", "tumor", "malignant", "leukemia", "lymphoma", "carcinoma", "oncolog", "chemotherapy", "radiation therapy", "metasta", "growth"]
    },
    "heart": {
        "display_name": "Heart Disease",
        "parent_category": "Heart & Cardiovascular",
        "keywords": ["heart", "cardiac", "cardiovascular", "coronary", "artery", "arterial", "cholesterol", "blood pressure", "hypertension", "stroke", "aneurysm", "pacemaker"]
    },
    "diabetes": {
        "display_name": "Diabetes",
        "parent_category": "Chronic Disease",
        "keywords": ["diabet", "blood sugar", "insulin", "glucose", "hypoglycemia", "hyperglycemia"]
    },
    "arthritis": {
        "display_name": "Arthritis & Joint Pain",
        "parent_category": "Pain & Mobility",
        "keywords": ["arthrit", "joint", "rheumat", "fibromyalgia", "lupus", "inflammation", "swelling", "stiff"]
    },
    "back_pain": {
        "display_name": "Back & Spine",
        "parent_category": "Pain & Mobility",
        "keywords": ["back", "spine", "spinal", "vertebr", "disc", "sciatica", "scoliosis", "lumbar", "cervical", "neck pain", "slipped"]
    },
    "blindness": {
        "display_name": "Blindness & Vision",
        "parent_category": "Eyes, Ears & Senses",
        "keywords": ["blind", "vision", "eye", "sight", "cataract", "glaucoma", "macular", "retina", "optic"]
    },
    "deafness": {
        "display_name": "Deafness & Hearing",
        "parent_category": "Eyes, Ears & Senses",
        "keywords": ["deaf", "hearing", "ear ", "ears ", "tinnitus", "auditory", "hearing aid", "cochlear"]
    },
    "paralysis": {
        "display_name": "Paralysis & Nerve Damage",
        "parent_category": "Pain & Mobility",
        "keywords": ["paralyz", "paralys", "paraly", "palsy", "palsi", "quadrip", "parap", "nerve damage", "neuropathy", "numbness", "wheelchair", "crippl", "lame", "bedridden", "inability_to_walk", "unable_to_walk", "couldn't walk", "could not walk", "polio"]
    },
    "respiratory": {
        "display_name": "Lungs & Breathing",
        "parent_category": "Chronic Disease",
        "keywords": ["lung", "breath", "asthma", "copd", "pneumonia", "bronch", "emphysema", "respiratory", "oxygen", "inhaler", "tuberculosis"]
    },
    "fever": {
        "display_name": "Fever & Infection",
        "parent_category": "Pain & Mobility",
        "keywords": ["fever", "flu", "influenza", "infection", "virus", "viral", "bacteria", "bacterial", "cold", "sick", "plague"]
    },
    "blood": {
        "display_name": "Blood Disorders",
        "parent_category": "Chronic Disease",
        "keywords": ["blood", "anemia", "issue_of_blood", "hemorrhage", "bleeding", "transfusion", "hemophilia"]
    },
    "headaches": {
        "display_name": "Headaches & Migraines",
        "parent_category": "Pain & Mobility",
        "keywords": ["headache", "migraine", "head pain", "cluster headache", "tension headache"]
    },
    "epilepsy": {
        "display_name": "Epilepsy & Seizures",
        "parent_category": "Mental & Neurological",
        "keywords": ["epilep", "seizure", "convuls", "fits"]
    },
    "kidney": {
        "display_name": "Kidney & Urinary",
        "parent_category": "Chronic Disease",
        "keywords": ["kidney", "renal", "dialysis", "urinary", "bladder", "prostate", "uti"]
    },

    # ----- NEW: BIBLICAL CATEGORIES -----
    "infertility": {
        "display_name": "Infertility & Birth",
        "parent_category": "Chronic Disease",
        "keywords": ["infertil", "barren", "conceive", "conception", "pregnancy", "miscarriage", "stillborn", "childbirth", "womb", "fertil", "premature_birth", "premature birth", "preterm"]
    },
    "stomach": {
        "display_name": "Stomach & Digestion",
        "parent_category": "Chronic Disease",
        "keywords": ["stomach", "digest", "ulcer", "acid reflux", "gerd", "ibs", "colitis", "crohn", "intestin", "colon", "bowel", "nausea", "vomit", "hernia"]
    },
    "skin": {
        "display_name": "Skin Conditions",
        "parent_category": "Chronic Disease",
        "keywords": ["skin", "eczema", "psoriasis", "rash", "acne", "dermat", "leprosy", "boil", "sore", "wound", "burn"]
    },

    # ----- MENTAL & EMOTIONAL -----
    "depression": {
        "display_name": "Depression & Anxiety",
        "parent_category": "Mental & Neurological",
        "keywords": ["depress", "anxiety", "anxious", "panic", "mental", "suicid", "hopeless", "despair", "nervous breakdown", "ptsd", "trauma", "fear", "worry", "stress", "nervous", "insanity", "insane", "crazy", "mental illness", "breakdown", "weakness"]
    },
    "addiction": {
        "display_name": "Addiction & Substance Abuse",
        "parent_category": "Mental & Neurological",
        "keywords": ["addict", "alcohol", "drug", "substance", "smoking", "tobacco", "cigarette", "withdrawal", "rehab", "sober", "drunk"]
    },
    "dementia": {
        "display_name": "Dementia & Memory",
        "parent_category": "Mental & Neurological",
        "keywords": ["dementia", "alzheimer", "memory loss", "cognitive", "senile", "forgetful"]
    },

    # ----- LIFE CIRCUMSTANCES -----
    "financial": {
        "display_name": "Financial Problems",
        "parent_category": "Financial & Provision",
        "keywords": ["financ", "money", "debt", "bankrupt", "poverty", "poor", "bills", "mortgage", "loan", "recession", "unemploy", "job loss", "income"]
    },
    "marriage": {
        "display_name": "Marriage & Relationships",
        "parent_category": "Family & Relationships",
        "keywords": ["marriage", "marital", "divorce", "spouse", "husband", "wife", "relationship", "family", "reconcil", "adultery", "infidelity", "affair"]
    },
    "death": {
        "display_name": "Death & Dying",
        "parent_category": "Cancer & Terminal Illness",
        "keywords": ["death", "dying", "terminal", "hospice", "life expectancy", "prognosis", "fatal", "deathbed", "coma", "incurable", "unconscious"]
    },
    "sin": {
        "display_name": "Sin & Spiritual Bondage",
        "parent_category": "Spiritual Warfare",
        "keywords": ["sin", "bondage", "oppression", "possess", "demon", "evil spirit", "deliverance", "occult", "witchcraft", "curse", "unclean_spirit", "oppressed_of_the_devil", "hell", "satan", "devil", "evil_spirit", "unsaved", "unbelief", "doubt", "darkness", "lost"]
    },
    "general_illness": {
        "display_name": "General Sickness",
        "parent_category": "Pain & Mobility",
        "keywords": ["disease", "diseases", "sickness", "sicknesses", "infirmit", "afflict", "ailment", "malady", "illness"]
    },
    "pain": {
        "display_name": "Pain & Suffering",
        "parent_category": "Pain & Mobility",
        "keywords": ["pain", "ache", "hurt", "suffering", "agony", "discomfort", "chronic pain"]
    },
}

def load_conditions():
    """Load unique conditions from CSV."""
    conditions = {}
    with open(CONDITIONS_CSV, 'r') as f:
        next(f)  # Skip header
        for line in f:
            parts = line.strip().split(',')
            if len(parts) >= 2:
                condition = parts[0].strip().lower()
                count = int(parts[1]) if parts[1].isdigit() else 0
                conditions[condition] = count
    return conditions

def cluster_conditions(conditions: dict) -> tuple:
    """
    Cluster conditions into master groups and identify unmapped conditions.
    Returns (clusters, unmapped_conditions).
    """
    clusters = defaultdict(lambda: {"conditions": [], "total_count": 0})
    unmapped = {}

    for condition, count in conditions.items():
        matched = False
        condition_lower = condition.lower()

        for cluster_id, cluster_info in MASTER_CLUSTERS.items():
            for keyword in cluster_info["keywords"]:
                if keyword.lower() in condition_lower:
                    clusters[cluster_id]["conditions"].append(condition)
                    clusters[cluster_id]["total_count"] += count
                    clusters[cluster_id]["display_name"] = cluster_info["display_name"]
                    clusters[cluster_id]["parent_category"] = cluster_info["parent_category"]
                    clusters[cluster_id]["keywords"] = cluster_info["keywords"]
                    matched = True
                    break
            if matched:
                break

        if not matched:
            unmapped[condition] = count

    return dict(clusters), unmapped

def main():
    print("=" * 60)
    print("MASTER CONDITION CLUSTERS")
    print("=" * 60)

    # Load conditions
    conditions = load_conditions()
    print(f"\nLoaded {len(conditions)} unique conditions from CSV")

    # Cluster them
    clusters, unmapped = cluster_conditions(conditions)

    # =========================================================================
    # SAFETY CHECK: Print unmapped conditions
    # =========================================================================
    print("\n" + "=" * 60)
    print("SAFETY CHECK: Top 20 Unmapped Conditions")
    print("=" * 60)

    sorted_unmapped = sorted(unmapped.items(), key=lambda x: x[1], reverse=True)[:20]
    total_unmapped_count = sum(unmapped.values())
    total_condition_count = sum(conditions.values())

    print(f"\nTotal unmapped: {len(unmapped)} conditions ({total_unmapped_count:,} mentions)")
    print(f"Coverage: {100 - (total_unmapped_count / total_condition_count * 100):.1f}%\n")

    for condition, count in sorted_unmapped:
        print(f"  {condition}: {count:,}")

    if len(unmapped) > 50:
        print(f"\n  ... and {len(unmapped) - 20} more unmapped conditions")

    # =========================================================================
    # OUTPUT: Create cluster output
    # =========================================================================
    print("\n" + "=" * 60)
    print("MASTER CLUSTERS CREATED")
    print("=" * 60)

    # Sort clusters by total count
    sorted_clusters = sorted(clusters.items(), key=lambda x: x[1]["total_count"], reverse=True)

    output_clusters = []
    for cluster_id, cluster_data in sorted_clusters:
        # Deduplicate and sort variations
        variations = sorted(set(cluster_data["conditions"]))

        cluster_output = {
            "id": cluster_id,
            "display_name": cluster_data["display_name"],
            "parent_category": cluster_data["parent_category"],
            "search_variations": variations,
            "keywords": cluster_data["keywords"],
            "total_count": cluster_data["total_count"]
        }
        output_clusters.append(cluster_output)

        print(f"\n{cluster_data['display_name']} ({cluster_id})")
        print(f"  Parent: {cluster_data['parent_category']}")
        print(f"  Count: {cluster_data['total_count']:,}")
        print(f"  Variations: {len(variations)}")

    # Save to JSON
    output_path = OUTPUT_DIR / "condition_clusters.json"
    with open(output_path, 'w') as f:
        json.dump(output_clusters, f, indent=2)

    print(f"\n\nSaved {len(output_clusters)} clusters to {output_path}")

    # Also save unmapped for review
    unmapped_path = OUTPUT_DIR / "unmapped_conditions.json"
    with open(unmapped_path, 'w') as f:
        json.dump(dict(sorted_unmapped), f, indent=2)

    print(f"Saved top 20 unmapped to {unmapped_path}")

    # Summary
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    print(f"Total clusters: {len(output_clusters)}")
    print(f"Total mapped conditions: {sum(len(c['search_variations']) for c in output_clusters)}")
    print(f"Total unmapped conditions: {len(unmapped)}")
    print(f"Coverage: {100 - (total_unmapped_count / total_condition_count * 100):.1f}%")

if __name__ == "__main__":
    main()
