# Kindle HUFF/CDIC 解压实现笔记

MOBI compression type 17480（AZW3 常见）。研究来源：libmobi / KindleUnpack / boko / calibre。

## 关键纠正

1. **没有 2-bit 选择器**（不是 0=literal、1=1字节词典...）。HUFF/CDIC 是**规范 Huffman 码 + 共享短语词典**：每个符号是可变长 Huffman 码（1–32 bit），直接映射到词典短语下标。单字节 literal 就是只含一个字节的词典条目。
2. **偏移约定**：HUFF 字段在 record 0 的**绝对偏移** `0x70`(112)=huff_rec_index、`0x74`(116)=huff_rec_count，均为大端 u32。若按 MOBI 头起点（record0+16）算则是 `0x60`/`0x64`——资料里两种写法都有。**本实现用绝对偏移**。
3. 压缩文本记录**从 byte 0 就是 bitstream**，没有 16 字节头；但记录尾部的 extra data（由 record0 `0xF2` 的 extra_flags 决定）要先去掉。

## 二进制布局（全部大端）

### 定位
- record0 `0x70`/`0x74` → huffIndex, huffCount
- 混合 KF8 文件要加 EXTH tag 121 (kf8Boundary) 到 huff_rec_index
- record[huffIndex] 是 HUFF，其后 huffCount-1 个 record 是 CDIC

### HUFF record（magic "HUFF\0\0\0\x18", header_len=24）
```
0x00  4  "HUFF"
0x04  4  header_length = 24
0x08  4  data1_offset (BE) = 24      -> cache table
0x0C  4  data2_offset (BE) = 1048    -> base table
0x10  4  LE cache offset (skip，重复数据)
0x14  4  LE base offset  (skip)
0x18  1024  256 × u32 BE cache table
0x418 256   64 × u32 BE base table = 32 对 (mincode,maxcode) 交错
0x518 ...   LE 重复
```
cache 项 v：`code_length = v & 0x1f`，`terminator = v & 0x80`，`maxcodeRaw = v >> 8`。
base 表第 i 项：`mincode[i] = rawMin << (32-i)`，`maxcode[i] = ((rawMax+1) << (32-i)) - 1`。下标 0 不用。

### CDIC record（magic "CDIC\0\0\0\x10", header_len=16）
```
0x00 4 "CDIC"; 0x04 4 header_length=16
0x08 4 index_count (总短语数); 0x0C 4 bits (码长)
0x10 index_count × u16 BE offsets（相对 BYTE 16！）
之后是词典数据。在 16+offset 处：u16 BE（最高位 1 = 叶子/literal，低 15 位 = 长度），后跟 length 字节。
```
`bits` 决定每个 CDIC 装多少短语（≤ 1<<bits）；`cdic_index = phraseIndex >> bits`。
非叶子（0x8000 清零）的条目是递归压缩的子流。

## 解压算法

维护 64 位大端滑动窗口 x、bit 计数 n 从 32 起，从记录前 8 字节载入（不足补 0）；n<=0 时再读 4 字节并 n+=32（4 字节重叠是有意的）。**MSB-first 消费**。JS 可用"按任意 bit 偏移读 32 位大端"等价实现。

每个符号：
1. `code = (x >> n) & 0xffffffff`；`t1 = cache[code >>> 24]`（高 8 位）。
2. `len = t1 & 0x1f`；`maxcode = (((t1 >>> 8) + 1) << (32 - len)) - 1`。
3. 若 terminator 位清零：`while (code < mincode[len]) len++`（上限 32）；`maxcode = maxcode_table[len]`。
4. `n -= len`；`bitsleft -= len`；`bitsleft < 0` 则停止。
5. **`phraseIndex = (maxcode - code) >>> (32 - len)`** —— 码在同一长度内是倒序的（最大码→下标 0）。这是最容易错的地方。
6. 取短语；非叶子则递归解压其字节（深度上限 20–32），缓存结果。追加到输出。

## 参考实现 URL
- libmobi: https://raw.githubusercontent.com/bfabiszewski/libmobi/master/src/compression.c → `mobi_decompress_huffman_internal()`；read.c → `mobi_parse_huff()`, `mobi_parse_cdic()`, `mobi_parse_huffdic()`
- KindleUnpack: https://raw.githubusercontent.com/kevinhendricks/KindleUnpack/master/lib/mobi_uncompress.py → `HuffcdicReader.loadHuff/loadCdic/unpack`（最清晰的 Python 参考）
- calibre 镜像: https://raw.githubusercontent.com/cdhigh/KindleEar/master/application/lib/calibre/ebooks/compression/mobi_uncompress.py
- boko (Rust): https://docs.rs/boko/0.5.0/src/boko/mobi/huffcdic.rs.html （有合成 fixture 和安全边界）
- EBook::Tools::Mobipocket manpage: https://manpages.debian.org/trixie/libebook-tools-perl/EBook::Tools::Mobipocket.3pm.en.html
- kindling-mobi 真实 fixture: https://crates.io/crates/kindling-mobi/0.44.0 → tests/fixtures/huffdic/

## 合成测试向量（我自己推导，未验证）
- HUFF: 256 个 cache 项全 = `0x0382`（len 2, terminator, maxcodeRaw 3）；base 表 i=2: min=0, max=3
- CDIC: phrases=4, bits=2；offset 表 `[8,11,14,17]`；条目 `0x8001`+'A','B','C','D' 在 16+off
- 压缩字节 `0xE4`（bit 对 `11 10 01 00`）→ 输出 `"ABCD"`（maxcode=0xFFFFFFFF 时 phraseIndex = 高2位取反）

## 常见坑
1. 倒序码：下标是 `maxcode - code` 不是 `code`
2. 全大端；用 data1/data2 的 BE 表，0x10/0x14 的 LE 副本是重复的
3. CDIC offset 相对 byte 16，不是 offset 表起点
4. 递归短语（0x8000 清零）要限深并缓存
5. 窗口 refill 读 8 字节但只前进 4 字节
6. 记录尾 extra data 要去；多字节字符可能跨记录
7. KF8 hybrid 要加 kf8Boundary，否则读到 JPEG
8. bitsleft 变负时静默 EOF（该符号不输出）
9. 零码长视为损坏，拒绝以防死循环
10. 资料对 MOBI 头偏移编号有分歧；代码里注明用绝对偏移
