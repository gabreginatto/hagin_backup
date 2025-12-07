import numpy as np

try:
    data = np.load("wwhs/backend/data/raw_embeddings.npz")
    print("Keys in NPZ:", list(data.keys()))
    for key in data.keys():
        print(f"{key}: {data[key].shape} - {data[key].dtype}")
except Exception as e:
    print(e)
