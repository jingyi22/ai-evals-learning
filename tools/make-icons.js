/* make-icons.js — 不依赖第三方库生成应用图标 PNG（与 icon.svg 同款：绿色圆角方块 + 白色对勾）
   用法：node tools/make-icons.js   输出 icon-192.png / icon-512.png / icon-maskable.png 到仓库根目录 */
var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var GREEN = [0x58, 0xcc, 0x02];
var WHITE = [255, 255, 255];
var SEGMENTS = [[150, 268, 222, 340], [222, 340, 362, 180]]; // 对勾两段，坐标系 512
var STROKE = 56;

function distSeg(px, py, x1, y1, x2, y2) {
  var dx = x2 - x1, dy = y2 - y1;
  var t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  var cx = x1 + t * dx, cy = y1 + t * dy;
  return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}
// 圆角矩形的有符号距离（内部为负）
function sdRoundRect(px, py, size, r) {
  var qx = Math.abs(px - size / 2) - (size / 2 - r);
  var qy = Math.abs(py - size / 2) - (size / 2 - r);
  var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}
function cov(d) { return Math.max(0, Math.min(1, 0.5 - d)); } // 1px 抗锯齿覆盖率

function render(size, maskable) {
  var scale = size / 512, ss = 3, raw = Buffer.alloc(size * (size * 4 + 1));
  for (var y = 0; y < size; y++) {
    var row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (var x = 0; x < size; x++) {
      var bg = 0, fg = 0;
      for (var sy = 0; sy < ss; sy++) {
        for (var sx = 0; sx < ss; sx++) {
          var px = (x + (sx + 0.5) / ss) / scale, py = (y + (sy + 0.5) / ss) / scale;
          var inside = maskable ? 1 : cov(sdRoundRect(px, py, 512, 112));
          if (inside <= 0) continue;
          bg += inside;
          var d = Infinity;
          for (var i = 0; i < SEGMENTS.length; i++) {
            var s = SEGMENTS[i];
            d = Math.min(d, distSeg(px, py, s[0], s[1], s[2], s[3]));
          }
          fg += inside * cov(d - STROKE / 2);
        }
      }
      var n = ss * ss, a = bg / n, f = fg / n, o = row + 1 + x * 4;
      if (a <= 0) { raw[o] = raw[o + 1] = raw[o + 2] = raw[o + 3] = 0; continue; }
      for (var c = 0; c < 3; c++) {
        var base = GREEN[c] * (a - f) + WHITE[c] * f;
        raw[o + c] = Math.round(base / a);
      }
      raw[o + 3] = Math.round(a * 255);
    }
  }
  return raw;
}

function crc32(buf) {
  var c, crc = 0xffffffff;
  for (var n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  var len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  var td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  var crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, maskable) {
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(render(size, maskable), { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

var root = path.join(__dirname, '..');
[[192, false, 'icon-192.png'], [512, false, 'icon-512.png'], [512, true, 'icon-maskable.png']].forEach(function (t) {
  var out = path.join(root, t[2]);
  fs.writeFileSync(out, png(t[0], t[1]));
  console.log('wrote ' + t[2] + ' (' + fs.statSync(out).size + ' bytes)');
});
