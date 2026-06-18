import struct

AOSP_DICT = r'C:\Users\loliyc\Downloads\aosp_dict_utf16.txt'
DICT_H = r'D:\Code\LoliAPP-main\jsapi\src\Spell\DictData.h'
DICT_MARKER = 'static const char kSpellDictData[] = R"DICT('

print("Step 1: Parse AOSP dictionary (UTF-16 LE)...")
aosp_entries = {}  # word -> (frequency_float, pinyin)
with open(AOSP_DICT, 'r', encoding='utf-16-le') as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        # Remove BOM if present
        if line.startswith('﻿'):
            line = line[1:]
        # Format: word freq flag pinyin_syllables...
        # Split into fields
        parts = line.split()
        if len(parts) < 4:
            continue
        word = parts[0]
        try:
            freq = float(parts[1])
        except ValueError:
            continue
        flag = parts[2]  # 0 or 1, skip for now
        pinyin = ' '.join(parts[3:])  # already space-separated syllables

        # If duplicate word exists, keep the one with higher frequency
        if word in aosp_entries:
            if freq > aosp_entries[word][0]:
                aosp_entries[word] = (freq, pinyin)
        else:
            aosp_entries[word] = (freq, pinyin)

print(f"  Parsed {len(aosp_entries)} unique entries")

# Show some stats
freqs = [v[0] for v in aosp_entries.values()]
freqs.sort()
print(f"  Frequency range: {freqs[0]:.2f} ~ {freqs[-1]:.2f}")
print(f"  Median frequency: {freqs[len(freqs)//2]:.2f}")

# Sample entries
for i, (w, (f, p)) in enumerate(list(aosp_entries.items())[:10]):
    print(f"  [{f:.2f}] {w} {p}")

# Map frequency to integer weight (0-255 scale for compactness)
# Use log scale to better distribute weights
import math
min_f = freqs[0]
max_f = freqs[-1]
def freq_to_weight(f):
    """Convert frequency float to 0-255 integer weight."""
    # Log scale: map [min_f, max_f] to [10, 255]
    log_min = math.log(min_f)
    log_max = math.log(max_f)
    log_val = math.log(f)
    normalized = (log_val - log_min) / (log_max - log_min)
    return max(1, min(255, int(normalized * 245 + 10)))

print(f"\nStep 2: Write trimmed DictData.h...")

# Read the original DictData.h structure
with open(DICT_H, 'r', encoding='utf-8') as f:
    header_lines = []
    marker_found = False
    for line in f:
        stripped = line.rstrip('\n\r')
        if not marker_found:
            if DICT_MARKER in stripped:
                marker_found = True
                # Extract everything up to and including the marker
                idx = stripped.find(DICT_MARKER)
                header_lines.append(stripped[:idx + len(DICT_MARKER)])
            else:
                header_lines.append(stripped)

last_header_idx = len(header_lines) - 1

# Write trimmed DictData.h
written = 0
with open(DICT_H, 'w', encoding='utf-8') as f:
    # Write header
    for i, hl in enumerate(header_lines):
        if i == last_header_idx:
            # This is the DICT marker line - first entry goes on same line
            f.write(hl)
            break
        f.write(hl + '\n')

    # Sort entries by frequency (most common first)
    sorted_entries = sorted(aosp_entries.items(), key=lambda x: -x[1][0])

    # Write first entry (on marker line)
    word, (freq, pinyin) = sorted_entries[0]
    weight = freq_to_weight(freq)
    f.write(f'{word}\t{pinyin}\t{weight}\n')
    written += 1

    # Write remaining entries
    for word, (freq, pinyin) in sorted_entries[1:]:
        weight = freq_to_weight(freq)
        f.write(f'{word}\t{pinyin}\t{weight}\n')
        written += 1

    # Write footer
    f.write(')DICT";\n')
    f.write('#endif\n')

print(f"  Written {written} entries")

# Check result
import os
size_mb = os.path.getsize(DICT_H) / (1024 * 1024)
print(f"\nDone! DictData.h size: {size_mb:.2f} MB")
