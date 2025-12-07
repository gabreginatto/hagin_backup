import json
import numpy as np
import argparse
from pathlib import Path
from tqdm import tqdm

def ingest_vectors(input_path: str, output_path: str, window_size: int = 4):
    print(f"Loading raw vectors from {input_path}...")
    
    with open(input_path, 'r') as f:
        raw_data = json.load(f)
    
    if not raw_data:
        print("No data found.")
        return

    # Sort data to ensure chronological order for sliding window
    # We assume 'id' or file structure implies order, but let's be safe if possible.
    # For now, we rely on the list order being correct from the extraction process.
    
    count = len(raw_data)
    dim = len(raw_data[0]['embedding'])
    print(f"Found {count} vectors with dimension {dim}")

    # Convert all raw embeddings to a matrix first for fast numpy ops
    print("Converting to matrix...")
    raw_matrix = np.array([x['embedding'] for x in raw_data], dtype=np.float32)
    
    # --- STEP 1: Sliding Window Averaging ---
    print(f"Applying sliding window (size={window_size}) averaging...")
    
    # We will compute the rolling average.
    # An efficient way in numpy for simple moving average:
    # We use cumsum to compute the sum of the last N vectors in O(1)
    
    # Pre-allocate output matrix
    # We can only produce (N - window_size + 1) full windows, 
    # but to keep indices aligned 1:1 with segments, we will pad the end.
    # Strategy: Entry 'i' will represent the window [i, i+window_size]
    
    averaged_matrix = np.zeros_like(raw_matrix)
    
    for i in tqdm(range(count)):
        # Determine the slice end. If we are near the end of the file, we truncate the window.
        # Ideally, we should not cross file boundaries.
        # Let's check file consistency.
        
        current_file = raw_data[i].get('file_name')
        
        # Find how far we can go in this file
        end_idx = i
        for offset in range(window_size):
            if (i + offset) < count and raw_data[i+offset].get('file_name') == current_file:
                end_idx = i + offset
            else:
                break
        
        # Slice includes end_idx
        window_vectors = raw_matrix[i : end_idx + 1]
        
        # Average
        if len(window_vectors) > 0:
            averaged_matrix[i] = np.mean(window_vectors, axis=0)
        else:
            averaged_matrix[i] = raw_matrix[i]

    # --- STEP 2: Quantization (Float32 -> Int8) ---
    print("Quantizing vectors to Int8...")
    
    # Normalize vectors first? 
    # Cosine similarity requires normalized vectors. 
    # Averaging un-normalized vectors is okay, but the result might not be unit length.
    # We should L2-normalize the averaged vectors before quantizing.
    
    norms = np.linalg.norm(averaged_matrix, axis=1, keepdims=True)
    # Avoid division by zero
    norms[norms == 0] = 1
    normalized_matrix = averaged_matrix / norms
    
    # Scale to -127..127
    # We assume values are generally within [-1, 1] after normalization.
    embeddings_int8 = (normalized_matrix * 127).astype(np.int8)
    
    # --- STEP 3: Extract Metadata ---
    ids = []
    texts = []
    filenames = []
    timestamps_start = []
    series_names = []

    print("Processing metadata...")
    for item in raw_data:
        ids.append(item.get('id', ''))
        texts.append(item.get('text', ''))
        filenames.append(item.get('file_name', ''))
        timestamps_start.append(item.get('timestamp_start', '00:00'))
        series_names.append(item.get('series', 'Unknown'))

    print(f"Saving to {output_path}...")
    np.savez_compressed(
        output_path,
        embeddings=embeddings_int8,
        ids=np.array(ids),
        texts=np.array(texts),
        filenames=np.array(filenames),
        timestamps_start=np.array(timestamps_start),
        series_names=np.array(series_names)
    )
    
    # Verify file size
    out_file = Path(output_path)
    print(f"Done! Output file size: {out_file.stat().st_size / (1024*1024):.2f} MB")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Convert JSON vectors to Optimized Windowed Int8 NPZ")
    parser.add_argument("--input", required=True, help="Input JSON file path")
    parser.add_argument("--output", required=True, help="Output NPZ file path")
    parser.add_argument("--window", type=int, default=4, help="Sliding window size (default: 4)")
    
    args = parser.parse_args()
    ingest_vectors(args.input, args.output, args.window)