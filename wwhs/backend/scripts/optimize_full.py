import json
import numpy as np
import argparse
from pathlib import Path
from tqdm import tqdm

def merge_and_optimize(emb_path: str, meta_path: str, output_path: str, window_size: int = 4):
    print(f"Loading raw embeddings from {emb_path}...")
    emb_data = np.load(emb_path)
    # Access the array directly. It might be memory-mapped if we used mmap_mode, 
    # but for 2.3GB we can load it into RAM on most modern machines.
    raw_matrix = emb_data['embeddings']
    
    print(f"Loading metadata from {meta_path}...")
    with open(meta_path, 'r') as f:
        metadata_list = json.load(f)
        
    count = len(metadata_list)
    emb_count = raw_matrix.shape[0]
    
    if count != emb_count:
        print(f"WARNING: Mismatch! Vectors: {emb_count}, Metadata: {count}")
        # We process the minimum common length
        limit = min(count, emb_count)
        raw_matrix = raw_matrix[:limit]
        metadata_list = metadata_list[:limit]
        count = limit

    print(f"Processing {count} items...")

    # --- STEP 1: Sliding Window Averaging ---
    print(f"Applying sliding window (size={window_size}) averaging...")
    
    averaged_matrix = np.zeros_like(raw_matrix)
    
    # We iterate and check file boundaries using metadata
    for i in tqdm(range(count)):
        current_file = metadata_list[i].get('file_name')
        
        # Determine window end
        end_idx = i
        for offset in range(window_size):
            if (i + offset) < count and metadata_list[i+offset].get('file_name') == current_file:
                end_idx = i + offset
            else:
                break
        
        # Slice and Average
        window_vectors = raw_matrix[i : end_idx + 1]
        averaged_matrix[i] = np.mean(window_vectors, axis=0)

    # Free up memory
    del raw_matrix

    # --- STEP 2: Normalization & Quantization ---
    print("Normalizing & Quantizing to Int8...")
    
    norms = np.linalg.norm(averaged_matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1
    normalized_matrix = averaged_matrix / norms
    
    embeddings_int8 = (normalized_matrix * 127).astype(np.int8)
    
    # Free up memory
    del averaged_matrix
    del normalized_matrix

    # --- STEP 3: Extract Metadata Arrays ---
    print("Structuring metadata...")
    ids = []
    texts = []
    filenames = []
    timestamps_start = []
    series_names = []

    for item in metadata_list:
        ids.append(item.get('id', ''))
        texts.append(item.get('text', ''))
        filenames.append(item.get('file_name', ''))
        timestamps_start.append(item.get('timestamp_start', '00:00'))
        
        # Parse series from file path if not present
        s = item.get('series', '')
        if not s and 'file_path' in item:
            parts = item['file_path'].split('/')
            if len(parts) > 1:
                s = parts[0]
        series_names.append(s)

    print(f"Saving optimized file to {output_path}...")
    np.savez_compressed(
        output_path,
        embeddings=embeddings_int8,
        ids=np.array(ids),
        texts=np.array(texts),
        filenames=np.array(filenames),
        timestamps_start=np.array(timestamps_start),
        series_names=np.array(series_names)
    )
    
    out_file = Path(output_path)
    print(f"Done! Final size: {out_file.stat().st_size / (1024*1024):.2f} MB")

if __name__ == "__main__":
    merge_and_optimize(
        "wwhs/backend/data/raw_embeddings.npz",
        "wwhs/backend/data/raw_metadata.json",
        "wwhs/backend/data/embeddings.npz"
    )
