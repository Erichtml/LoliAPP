const QR_SIZE = 25;
const QR_CAPACITY_CHARS = 38;
const QR_DATA_CODEWORDS = 28;
const QR_EC_CODEWORDS = 16;
const QR_TOTAL_CODEWORDS = 44;
const QR_REMAINDER_BITS = 7;
const QR_FORMAT_INFO_M = 0x5412;
const QR_EC_EXP = [0, 25, 1, 50, 2, 26, 198, 75, 199, 27, 104, 51, 238, 223, 3, 100, 4, 224, 14, 52, 141, 129, 239, 76, 113, 8, 200, 248, 105, 28, 193, 125, 194, 29, 181, 249, 185, 39, 106, 77, 228, 166, 114, 154, 201, 9, 120, 101, 47, 138, 5, 33, 15, 225, 36, 18, 240, 130, 69, 53, 147, 218, 142, 150, 143, 219, 189, 54, 208, 206, 148, 19, 92, 210, 241, 64, 70, 131, 56, 102, 221, 253, 48, 191, 6, 139, 98, 179, 37, 226, 152, 34, 136, 145, 16, 126, 110, 72, 195, 163, 182, 30, 66, 58, 107, 40, 84, 250, 133, 61, 186, 43, 121, 10, 21, 155, 159, 94, 202, 78, 212, 172, 229, 243, 115, 167, 87, 175, 88, 168, 80, 244, 234, 214, 116, 79, 174, 233, 213, 231, 230, 173, 232, 44, 215, 117, 122, 235, 22, 11, 245, 89, 203, 95, 176, 156, 169, 81, 160, 127, 12, 246, 111, 23, 196, 73, 236, 216, 67, 31, 45, 164, 118, 123, 183, 204, 187, 62, 90, 251, 96, 177, 134, 59, 82, 161, 108, 170, 85, 41, 157, 151, 178, 135, 144, 97, 190, 220, 252, 188, 149, 207, 205, 55, 63, 91, 209, 83, 57, 132, 60, 65, 162, 109, 71, 20, 42, 158, 93, 86, 242, 211, 171, 68, 17, 146, 217, 35, 32, 46, 137, 180, 124, 184, 38, 119, 153, 227, 165, 103, 74, 237, 222, 197, 49, 254, 24, 13, 99, 140, 128, 192, 247, 112, 7];
const QR_EC_LOG = [0, 0, 1, 25, 2, 50, 26, 198, 3, 223, 51, 238, 27, 104, 75, 199, 4, 100, 224, 14, 52, 141, 129, 239, 28, 193, 125, 194, 29, 181, 249, 185, 5, 33, 15, 225, 36, 18, 240, 130, 69, 53, 147, 218, 142, 150, 143, 219, 189, 54, 208, 206, 148, 19, 92, 210, 241, 64, 70, 131, 56, 102, 221, 253, 48, 191, 6, 139, 98, 179, 37, 226, 152, 34, 136, 145, 16, 126, 110, 72, 195, 163, 182, 30, 66, 58, 107, 40, 84, 250, 133, 61, 186, 43, 121, 10, 21, 155, 159, 94, 202, 78, 212, 172, 229, 243, 115, 167, 87, 175, 88, 168, 80, 244, 234, 214, 116, 79, 174, 233, 213, 231, 230, 173, 232, 44, 215, 117, 122, 235, 22, 11, 245, 89, 203, 95, 176, 156, 169, 81, 160, 127, 12, 246, 111, 23, 196, 73, 236, 216, 67, 31, 45, 164, 118, 123, 183, 204, 187, 62, 90, 251, 96, 177, 134, 59, 82, 161, 108, 170, 85, 41, 157, 151, 178, 135, 144, 97, 190, 220, 252, 188, 149, 207, 205, 55, 63, 91, 209, 83, 57, 132, 60, 65, 162, 109, 71, 20, 42, 158, 93, 86, 242, 211, 171, 68, 17, 146, 217, 35, 32, 46, 137, 180, 124, 184, 38, 119, 153, 227, 165, 103, 74, 237, 222, 197, 49, 254, 24, 13, 99, 140, 128, 192, 247, 112, 7, 112];

class BitWriter {
    bits: number[] = [];
    put(value: number, length: number) {
        for (let i = length - 1; i >= 0; i -= 1) {
            this.bits.push((value >> i) & 1);
        }
    }
    toBytes(): number[] {
        const bytes: number[] = [];
        for (let i = 0; i < this.bits.length; i += 8) {
            let value = 0;
            for (let bit = 0; bit < 8; bit += 1) {
                value = (value << 1) | (this.bits[i + bit] || 0);
            }
            bytes.push(value);
        }
        return bytes;
    }
}

function gfMul(x: number, y: number): number {
    if (x === 0 || y === 0) return 0;
    return QR_EC_EXP[(QR_EC_LOG[x] + QR_EC_LOG[y]) % 255];
}

function generatorPoly(degree: number): number[] {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j += 1) {
            next[j] ^= gfMul(poly[j], QR_EC_EXP[i]);
            next[j + 1] ^= poly[j];
        }
        poly = next;
    }
    return poly;
}

function reedSolomon(data: number[], degree: number): number[] {
    const gen = generatorPoly(degree);
    const result = data.concat(new Array(degree).fill(0));
    for (let i = 0; i < data.length; i += 1) {
        const coef = result[i];
        if (coef === 0) continue;
        for (let j = 0; j < gen.length; j += 1) {
            result[i + j] ^= gfMul(gen[j], coef);
        }
    }
    return result.slice(result.length - degree);
}

function encodeAlphanumeric(text: string): number[] {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
    const bits = new BitWriter();
    bits.put(0b0010, 4);
    bits.put(text.length, 9);
    for (let i = 0; i < text.length; i += 2) {
        const first = chars.indexOf(text[i]);
        const second = i + 1 < text.length ? chars.indexOf(text[i + 1]) : -1;
        if (first < 0 || (i + 1 < text.length && second < 0)) {
            throw new Error('unsupported QR text');
        }
        if (second >= 0) {
            bits.put(first * 45 + second, 11);
        } else {
            bits.put(first, 6);
        }
    }
    const dataCapacityBits = QR_DATA_CODEWORDS * 8;
    bits.put(0, Math.min(4, dataCapacityBits - bits.bits.length));
    while (bits.bits.length % 8 !== 0) bits.put(0, 1);
    const bytes = bits.toBytes();
    let pad = 0;
    while (bytes.length < QR_DATA_CODEWORDS) {
        bytes.push(pad % 2 === 0 ? 0xec : 0x11);
        pad += 1;
    }
    return bytes;
}

function setupFinder(matrix: number[][], reserved: boolean[][], row: number, col: number) {
    for (let y = -1; y <= 7; y += 1) {
        for (let x = -1; x <= 7; x += 1) {
            const r = row + y;
            const c = col + x;
            if (r < 0 || c < 0 || r >= QR_SIZE || c >= QR_SIZE) continue;
            reserved[r][c] = true;
            matrix[r][c] = (y >= 0 && y <= 6 && (x === 0 || x === 6)) || (x >= 0 && x <= 6 && (y === 0 || y === 6)) || (y >= 2 && y <= 4 && x >= 2 && x <= 4) ? 1 : 0;
        }
    }
}

function setReserved(matrix: number[][], reserved: boolean[][], row: number, col: number, value: number) {
    matrix[row][col] = value;
    reserved[row][col] = true;
}

function setupPatterns(matrix: number[][], reserved: boolean[][]) {
    setupFinder(matrix, reserved, 0, 0);
    setupFinder(matrix, reserved, 0, QR_SIZE - 7);
    setupFinder(matrix, reserved, QR_SIZE - 7, 0);
    for (let i = 8; i < QR_SIZE - 8; i += 1) {
        setReserved(matrix, reserved, 6, i, i % 2 === 0 ? 1 : 0);
        setReserved(matrix, reserved, i, 6, i % 2 === 0 ? 1 : 0);
    }
    for (let y = -2; y <= 2; y += 1) {
        for (let x = -2; x <= 2; x += 1) {
            setReserved(matrix, reserved, 18 + y, 18 + x, Math.abs(x) === 2 || Math.abs(y) === 2 || (x === 0 && y === 0) ? 1 : 0);
        }
    }
    for (let i = 0; i < 8; i += 1) {
        setReserved(matrix, reserved, 8, i, 0);
        setReserved(matrix, reserved, i, 8, 0);
        setReserved(matrix, reserved, 8, QR_SIZE - 1 - i, 0);
        setReserved(matrix, reserved, QR_SIZE - 1 - i, 8, 0);
    }
    setReserved(matrix, reserved, 8, 8, 0);
    setReserved(matrix, reserved, QR_SIZE - 8, 8, 1);
}

function mask(row: number, col: number): boolean {
    return (row + col) % 2 === 0;
}

function placeData(matrix: number[][], reserved: boolean[][], codewords: number[]) {
    const bits: number[] = [];
    codewords.forEach((byte) => {
        for (let i = 7; i >= 0; i -= 1) bits.push((byte >> i) & 1);
    });
    for (let i = 0; i < QR_REMAINDER_BITS; i += 1) bits.push(0);
    let index = 0;
    let direction = -1;
    for (let col = QR_SIZE - 1; col > 0; col -= 2) {
        if (col === 6) col -= 1;
        let row = direction === -1 ? QR_SIZE - 1 : 0;
        while (row >= 0 && row < QR_SIZE) {
            for (let offset = 0; offset < 2; offset += 1) {
                const c = col - offset;
                if (!reserved[row][c]) {
                    const bit = (bits[index++] || 0) ^ (mask(row, c) ? 1 : 0);
                    matrix[row][c] = bit;
                }
            }
            row += direction;
        }
        direction *= -1;
    }
}

function setupFormat(matrix: number[][], reserved: boolean[][]) {
    const bits = QR_FORMAT_INFO_M;
    const formatPositionsA = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    const formatPositionsB = [[QR_SIZE - 1,8],[QR_SIZE - 2,8],[QR_SIZE - 3,8],[QR_SIZE - 4,8],[QR_SIZE - 5,8],[QR_SIZE - 6,8],[QR_SIZE - 7,8],[8,QR_SIZE - 8],[8,QR_SIZE - 7],[8,QR_SIZE - 6],[8,QR_SIZE - 5],[8,QR_SIZE - 4],[8,QR_SIZE - 3],[8,QR_SIZE - 2],[8,QR_SIZE - 1]];
    for (let i = 0; i < 15; i += 1) {
        const bit = (bits >> i) & 1;
        setReserved(matrix, reserved, formatPositionsA[i][0], formatPositionsA[i][1], bit);
        setReserved(matrix, reserved, formatPositionsB[i][0], formatPositionsB[i][1], bit);
    }
}

function createMatrix(text: string): number[][] {
    if (text.length > QR_CAPACITY_CHARS) {
        throw new Error('QR text too long');
    }
    const data = encodeAlphanumeric(text.toUpperCase());
    const ec = reedSolomon(data, QR_EC_CODEWORDS);
    const matrix = Array.from({ length: QR_SIZE }, () => new Array(QR_SIZE).fill(0));
    const reserved = Array.from({ length: QR_SIZE }, () => new Array(QR_SIZE).fill(false));
    setupPatterns(matrix, reserved);
    placeData(matrix, reserved, data.concat(ec).slice(0, QR_TOTAL_CODEWORDS));
    setupFormat(matrix, reserved);
    return matrix;
}

export async function createQrPng(path: string, text: string): Promise<string> {
    const matrix = createMatrix(text);
    const scale = 6;
    const quiet = 4;
    const size = (QR_SIZE + quiet * 2) * scale;
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`, `<rect width="${size}" height="${size}" fill="#ffffff"/>`];
    for (let r = 0; r < QR_SIZE; r += 1) {
        for (let c = 0; c < QR_SIZE; c += 1) {
            if (matrix[r][c]) {
                parts.push(`<rect x="${(c + quiet) * scale}" y="${(r + quiet) * scale}" width="${scale}" height="${scale}" fill="#000000"/>`);
            }
        }
    }
    parts.push('</svg>');
    const shell = (await import('sixi') as any).default?.Shell || (await import('sixi') as any).Shell;
    await shell.writeFile({ path, content: parts.join('') });
    return path;
}
