#!/usr/bin/env node
/*
 * K-BRAIN 퍼블리싱 빌드 스크립트 (의존 패키지 없음, Node 단독 실행)
 *
 *   node build.js           src/pages/*.html 의 include 를 합쳐 dist/ 에 출력
 *   node build.js --watch   src/, css/, js/, images/ 변경 시 자동으로 다시 빌드
 *
 * 페이지에서 공통 영역 불러오기 :  <!-- @include include/header.html -->
 *   - 경로는 src/ 기준, include 안에서 다른 include 를 다시 불러올 수 있음
 *   - 주석이 있던 줄의 들여쓰기를 include 의 각 줄에 그대로 적용
 *
 * 출력 폴더(dist)는 페이지가 모두 최상위에 놓이는 평평한 구조 → 리소스는 css/ js/ images/ 상대경로 그대로 사용
 */
'use strict';

var fs = require('fs');
var path = require('path');

var ROOT = __dirname;
var SRC = path.join(ROOT, 'src');
var PAGES = path.join(SRC, 'pages');
var DIST = path.join(ROOT, 'dist');

// 그대로 dist 로 복사하는 정적 리소스 (폴더 또는 파일)
var STATIC = ['css', 'js', 'images', 'video'];

var INCLUDE_RE = /^([ \t]*)<!--\s*@include\s+([^\s]+)\s*-->[ \t]*$/;

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function expand(text, stack, from) {
  return text.split('\n').map(function (line) {
    var m = line.match(INCLUDE_RE);
    if (!m) return line;

    var indent = m[1];
    var file = path.join(SRC, m[2]);
    if (!fs.existsSync(file)) throw new Error(from + ' : include 파일이 없습니다 → ' + m[2]);
    if (stack.indexOf(file) !== -1) throw new Error(from + ' : include 가 순환합니다 → ' + m[2]);

    var body = expand(readText(file).replace(/\n+$/, ''), stack.concat(file), m[2]);
    return body.split('\n').map(function (l) { return l ? indent + l : l; }).join('\n');
  }).join('\n');
}

function rmDist() {
  if (fs.existsSync(DIST)) fs.rmSync(DIST, { recursive: true, force: true });
}

function build(keepDist) {
  var started = Date.now();
  if (!keepDist) rmDist(); // watch 중에는 지우지 않고 덮어써서 Live Server 가 잠깐 404 나지 않게 함
  fs.mkdirSync(DIST, { recursive: true });

  var pages = fs.existsSync(PAGES) ? fs.readdirSync(PAGES).filter(function (f) { return /\.html$/.test(f); }) : [];
  pages.forEach(function (name) {
    var out = expand(readText(path.join(PAGES, name)), [], name);
    fs.writeFileSync(path.join(DIST, name), out, 'utf8');
  });

  STATIC.forEach(function (name) {
    var from = path.join(ROOT, name);
    if (!fs.existsSync(from)) return;
    fs.cpSync(from, path.join(DIST, name), { recursive: true });
  });

  console.log('[build] pages ' + pages.length + '개 → dist/  (' + (Date.now() - started) + 'ms)');
}

function safeBuild() {
  try { build(true); } catch (e) { console.error('[build] 실패 : ' + e.message); }
}

if (process.argv.indexOf('--watch') === -1) {
  try { build(); } catch (e) { console.error('[build] 실패 : ' + e.message); process.exit(1); }
} else {
  try { build(); } catch (e) { console.error('[build] 실패 : ' + e.message); }
  var timer;
  ['src', 'css', 'js', 'images', 'video'].forEach(function (dir) {
    var target = path.join(ROOT, dir);
    if (!fs.existsSync(target)) return;
    fs.watch(target, { recursive: true }, function () {
      clearTimeout(timer);
      timer = setTimeout(safeBuild, 150);
    });
  });
  console.log('[build] 변경 감시 중 … (종료: Ctrl+C)');
}
