(function () {
	'use strict';

	var $ = function (s, p) { return (p || document).querySelector(s); };
	var $$ = function (s, p) { return Array.prototype.slice.call((p || document).querySelectorAll(s)); };
	var isMobile = function () { return window.matchMedia('(max-width: 767px)').matches; };

	/* ---------- 히어로 영상 : 브라우저별 소스 선택 ---------- */
	function initHeroVideo() {
		var wrap = $('[data-hero-video]');
		if (!wrap) return;
		var video = $('video', wrap);
		if (!video) return;
		var small = window.matchMedia('(max-width: 767px)').matches;
		var size = small ? '720' : '1080';
		var ua = navigator.userAgent;
		var isSafari = /^((?!chrome|android|crios|fxios|edg).)*(safari|iphone|ipad)/i.test(ua);
		var base = 'video/kbrain_symbol_final_' + size;
		if (isSafari) {
			video.classList.add('is-blend');
			video.src = base + '_onblack.mp4';
		} else {
			video.src = base + '.webm';
		}
		var p = video.play();
		if (p && p.catch) p.catch(function () {});
		/* Safari/iPhone: 검은 배경 영상 + mix-blend-mode 는 iOS 에서 먹지 않아 검은 네모로 보인다.
		   그래서 WebGL 캔버스로 프레임을 그리면서 밝기(r,g,b 중 최대값)를 알파로 바꿔 검정을 투명 처리한다(스크린 합성과 같은 결과). */
		if (isSafari && blackToAlpha(video, wrap)) video.classList.remove('is-blend');
	}

	function blackToAlpha(video, wrap) {
		try {
			var canvas = document.createElement('canvas');
			canvas.className = 'visual-video-canvas';
			canvas.setAttribute('aria-hidden', 'true');
			var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
			if (!gl) return false;
			var sh = function (type, src) {
				var s = gl.createShader(type);
				gl.shaderSource(s, src);
				gl.compileShader(s);
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader');
				return s;
			};
			var prog = gl.createProgram();
			gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
			gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D t;void main(){vec3 c=texture2D(t,v).rgb;float a=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c,a);}'));
			gl.linkProgram(prog);
			if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
			gl.useProgram(prog);
			var buf = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, buf);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
			var loc = gl.getAttribLocation(prog, 'p');
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
			var tex = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.clearColor(0, 0, 0, 0);
			var sized = false;
			var draw = function () {
				if (video.readyState >= 2 && video.videoWidth) {
					if (!sized) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; gl.viewport(0, 0, canvas.width, canvas.height); sized = true; }
					gl.clear(gl.COLOR_BUFFER_BIT);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
					gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
				}
				if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw);
				else window.requestAnimationFrame(draw);
			};
			wrap.appendChild(canvas);
			video.style.opacity = '0'; // 영상은 재생만 하고 화면에는 캔버스만 보인다
			draw();
			return true;
		} catch (e) { return false; }
	}

	/* ---------- 히어로 슬라이드 : 한 줄씩 등장 + 페이징 로딩바 ----------
	   슬라이드가 시작되면 줄(.visual-line)이 --d 순서대로 아래→위로 등장하고, 같은 시간 동안
	   해당 번호의 보라색 바가 왼쪽부터 채워진다(CSS animation, 길이는 --visual-dur).
	   바가 다 차면(animationend) 현재 슬라이드가 사라지고 다음 슬라이드/다음 바로 이어진다.
	   이전 슬라이드의 바는 채워진 채로 남고, 마지막(3번) 다음에는 1번으로 돌아가며 바가 초기화된다. */
	function initVisual() {
		var root = $('[data-visual-carousel]');
		if (!root) return;
		var slides = $$('[data-visual-slide]', root);
		var bars = $$('.visual-paging-bar', root);
		var btns = $$('.visual-paging-count button', root);
		var bgs = $$('.visual-bg i');
		if (!slides.length || slides.length !== bars.length) return;
		var cur = 0;
		var busy = false;
		/* 슬라이드별 배경: 글자가 빠지기 시작할 때 함께 교차 페이드.
		   숫자(.visual-num)가 없는 슬라이드면 캐러셀에 is-no-num → 모바일에서 페이징·영상이 위로 올라감(CSS) */
		function setBg(n) {
			bgs.forEach(function (b, i) { b.classList.toggle('is-active', i === n); });
			root.classList.toggle('is-no-num', !slides[n].querySelector('.visual-num'));
		}
		setBg(0);

		slides.forEach(function (sl) {
			var base = 0;
			$$('.visual-line', sl).forEach(function (el, i) {
				/* 숫자 줄은 간격을 좁혀(0.3칸) 거의 한꺼번에 나타나게 한다. */
				if (el.classList.contains('visual-num-item')) { el.style.setProperty('--d', base); base += 0.3; }
				else { el.style.setProperty('--d', i); base = i + 1; }
			});
		});

		/* 숫자 카운트: 제자리에서 0 → 목표값으로 올라간다(3번 슬라이드가 시작될 때마다). 폭은 최종 값에 고정해 옆 글자가 흔들리지 않게 한다. */
		var counters = $$('.visual-num-item dd b', root).map(function (b) {
			var item = b.closest('.visual-num-item');
			var finalText = b.textContent.trim();
			b.setAttribute('aria-label', finalText);
			b.style.display = 'inline-block';
			b.style.minWidth = b.getBoundingClientRect().width / (parseFloat(getComputedStyle(b).fontSize) || 50) + 'em';
			return {
				el: b,
				finalText: finalText,
				target: parseInt(finalText.replace(/\D/g, ''), 10),
				delay: (0.1 + (parseFloat(item.style.getPropertyValue('--d')) || 0) * 0.25 + 0.1) * 1000,
				suffix: (finalText.match(/\D+$/) || [''])[0],
				raf: 0, timer: 0
			};
		});
		/* 네 숫자는 동시에 카운트: 첫 번째 숫자 줄이 나타나는 시점에 함께 시작해 같은 시간 동안 올라간다. */
		var startAt = Math.min.apply(null, counters.map(function (c) { return c.delay; }));
		counters.forEach(function (c) { c.delay = startAt; c.dur = 2400; });
		var fmt = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		function runCount() {
			counters.forEach(function (c) {
				window.cancelAnimationFrame(c.raf);
				window.clearTimeout(c.timer);
				if (reduce) { c.el.textContent = c.finalText; return; }
				c.el.textContent = '0';
				c.timer = window.setTimeout(function () {
					var t0 = performance.now();
					var tick = function (now) {
						var p = Math.min(1, (now - t0) / c.dur);
						var e = p >= 1 ? 1 : 1 - Math.pow(2, -9 * p); // easeOutExpo: 처음엔 확 올라가고 끝에서 아주 천천히
						c.el.textContent = p >= 1 ? c.finalText : fmt(Math.round(c.target * e)) + c.suffix;
						if (p < 1) c.raf = window.requestAnimationFrame(tick);
					};
					tick(t0);
				}, c.delay);
			});
		}

		function show(n) {
			cur = n;
			slides.forEach(function (sl, i) {
				sl.classList.remove('is-leaving');
				sl.classList.toggle('is-active', i === n);
			});
			btns.forEach(function (b, i) { b.classList.toggle('is-active', i === n); });
			/* 현재 바가 왼쪽→오른쪽으로 채워지고, 앞 번호 바는 채워진 채로 유지(is-done). 뒤 번호 바는 바로 비움(is-reset) → 1번으로 돌아가면 전부 초기화 */
			bars.forEach(function (b, i) {
				if (b.classList.contains('is-drain')) { // 3→1 리셋 연출이 끝난 바 정리(이미 비어 있음)
					var f = $('i', b);
					b.classList.remove('is-drain');
					f.style.transform = ''; f.style.transitionDelay = '';
				}
				if (i === n) { b.classList.remove('is-reset', 'is-done'); return; }
				if (i < n) { b.classList.remove('is-active', 'is-reset'); b.classList.add('is-done'); return; }
				if (b.classList.contains('is-active') || b.classList.contains('is-done')) {
					b.classList.remove('is-active', 'is-done');
					b.classList.add('is-reset');
				}
			});
			void root.offsetWidth; // 애니메이션 재시작
			bars[n].classList.add('is-active');
			if (slides[n].querySelector('.visual-num')) runCount();
		}

		/* 3 → 1 로 넘어갈 때만: 채워진 보라 바가 왼쪽부터 오른쪽으로 빠르게 빠져나가듯 비워진 뒤(슬라이드 전환 0.45s 동안) 1번 바가 다시 채워진다.
		   지금 보이는 크기(채우는 중이면 그 길이)에서 시작해 바마다 차례로(0.13s씩) 오른쪽 기준으로 줄어든다. */
		var DRAIN = 130;
		function drainBars() {
			if (reduce) return;
			bars.forEach(function (b, i) {
				var f = $('i', b);
				// 시작값도 scaleX() 형태로: matrix() → scaleX(0) 는 보간이 안 돼 전환 없이 즉시 바뀜
				var m = getComputedStyle(f).transform;
				f.style.transform = 'scaleX(' + (m === 'none' ? 1 : new DOMMatrix(m).a) + ')';
				b.classList.remove('is-active', 'is-done', 'is-reset');
				b.classList.add('is-drain');
				f.style.transitionDelay = (i * DRAIN) + 'ms';
			});
			void root.offsetWidth;
			bars.forEach(function (b) { $('i', b).style.transform = 'scaleX(0)'; });
		}

		function go(n) {
			if (busy || n === cur) return;
			busy = true;
			if (n === 0 && cur === slides.length - 1) drainBars();
			setBg(n);
			slides[cur].classList.add('is-leaving');
			setTimeout(function () { show(n); busy = false; }, 450);
		}

		bars.forEach(function (bar, i) {
			$('i', bar).addEventListener('animationend', function () {
				if (i !== cur) return;
				// 다 찬 바를 애니메이션이 아닌 고정 상태(is-done)로 바꿔 둔다 → 다음 바가 시작될 때 이 바가 안정적으로 짧아진다
				bar.classList.remove('is-active');
				bar.classList.add('is-done');
				go((cur + 1) % slides.length);
			});
		});
		btns.forEach(function (b, i) {
			b.addEventListener('click', function () { go(i); });
		});
	}

	/* ---------- 히어로 스택(768~1540px): DK 띠가 아래로 내려간 모드에서 스크롤할 때 캐러셀은 고정, DK 띠가 위로 덮으며 올라오게 ---------- */
	function initHeroStack() {
		var hero = $('.visual');
		if (!hero) return;
		var mq = window.matchMedia('(min-width: 768px) and (max-width: 1540px)');
				var update = function () {
			var y = mq.matches ? Math.max(0, Math.min(hero.offsetHeight, window.scrollY)) : 0;
			hero.style.setProperty('--dk-shift', y + 'px');
		};
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		update();
	}

	/* ---------- 헤더 : 스크롤 배경 + 모바일 메뉴 ---------- */
	function initHeader() {
		var header = $('[data-header]');
		var btn = $('[data-menu-btn]');
		if (!header) return;
		/* 헤더 뒤에 깔린 콘텐츠 배경이 밝으면(흰색 계열) .is-light → 흰 배경·검정 글자로 반전.
		   헤더 세로 중앙, 왼쪽 끝 지점 아래에 있는 요소에서 위로 올라가며 처음 만나는 불투명 배경색의 밝기로 판단한다. */
		var isSub = !!$('.sub-page');
		var bgLight = function () {
			var y = header.offsetHeight / 2;
			var els = document.elementsFromPoint(5, y);
			for (var i = 0; i < els.length; i++) {
				if (header.contains(els[i])) continue;
				for (var el = els[i]; el && el !== document.documentElement; el = el.parentElement) {
					var m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
					if (m && (m[3] === undefined || +m[3] > 0.5)) {
						return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 > 0.6;
					}
				}
				break;
			}
			return false;
		};
		/* PC 2뎁스 메뉴: 1뎁스 칸에 마우스/키보드 포커스가 오면 그 메뉴의 레이어를 열고(.is-on) 헤더를 흰색+뒤 화면 딤(.is-gnb-on).
		   칸을 벗어나면 짧게 기다렸다 닫는다(옆 메뉴로 옮겨 가는 동안 깜빡이지 않게). Esc 로 닫기 */
		var gnbItems = $$('.header-gnb-list > li', header);
		var mqPC = window.matchMedia('(min-width: 1025px)');
		var gnbTimer = 0;
		/* 공용 흰 배경 판: 옆 메뉴로 옮겨 가도 닫히지 않고 새 레이어의 크기·위치로 바뀐다 */
		var subBg = document.createElement('span');
		subBg.className = 'header-sub-bg';
		subBg.setAttribute('aria-hidden', 'true');
		header.appendChild(subBg);
		var EDGE = 20; /* 레이어가 화면 가장자리에 붙지 않게 남길 최소 여백 */
		var FREE = 120, PULL = .4; /* 1뎁스 줄 끝에서 FREE(px) 넘게 바깥으로 빠진 만큼의 PULL 비율만큼 안쪽으로 당김 */
		var placeSub = function (li) { /* 레이어를 1뎁스 가운데 기준으로 놓되, 바깥으로 많이 빠지면 안쪽 보정 + 화면 밖이면 안쪽으로 당김 */
			var sub = $('.header-sub', li);
			var hr = header.getBoundingClientRect(), lr = $('.header-gnb-1st', li).getBoundingClientRect();
			var firstR = $('.header-gnb-1st', gnbItems[0]).getBoundingClientRect(), lastR = $('.header-gnb-1st', gnbItems[gnbItems.length - 1]).getBoundingClientRect();
			var w = sub.offsetWidth;
			var x = lr.left + lr.width / 2 - hr.left - w / 2;
			var outL = (firstR.left - hr.left) - x - FREE, outR = (x + w) - (lastR.right - hr.left) - FREE;
			if (outL > 0) x += outL * PULL;
			if (outR > 0) x -= outR * PULL;
			/* AX 테마 레이어: 1뎁스 메뉴 줄 전체의 가운데에 놓음(첫 메뉴라 왼쪽으로 치우치지 않게) */
			if (sub.classList.contains('header-sub--theme')) x = (firstR.left + lastR.right) / 2 - hr.left - w / 2;
			x = Math.max(EDGE, Math.min(x, header.clientWidth - EDGE - w));
			sub.style.setProperty('--sx', x + 'px');
			return { x: x, w: w, h: sub.offsetHeight };
		};
		var openGnb = function (li) {
			window.clearTimeout(gnbTimer);
			var wasOn = header.classList.contains('is-gnb-on');
			if (li) {
				var b = placeSub(li);
				if (!wasOn) subBg.style.transition = 'none'; /* 처음 열 때는 판을 그 자리·크기로 바로 놓고 아래로 내려오기만 */
				subBg.style.setProperty('--bx', b.x + 'px');
				subBg.style.setProperty('--bw', b.w + 'px');
				subBg.style.setProperty('--bh', b.h + 'px');
				if (!wasOn) { void subBg.offsetWidth; subBg.style.transition = ''; }
			}
			header.classList.toggle('is-gnb-switch', !!li && wasOn);
			gnbItems.forEach(function (x) { x.classList.toggle('is-on', x === li); });
			header.classList.toggle('is-gnb-on', !!li);
		};
		var closeGnbSoon = function () { window.clearTimeout(gnbTimer); gnbTimer = window.setTimeout(function () { openGnb(null); }, 300); }; /* 옆 메뉴로 옮겨 가는 동안 닫히지 않게 여유 */
		/* 판이 바뀌는 중에 레이어보다 넓은 판 위로 지나가도 닫히지 않게 */
		subBg.addEventListener('mouseenter', function () { if (mqPC.matches) window.clearTimeout(gnbTimer); });
		subBg.addEventListener('mouseleave', function () { if (mqPC.matches) closeGnbSoon(); });
		/* 닫혀 있는 레이어도 미리 제자리에 놓아 둔다(안 보이는 레이어가 화면 밖으로 삐져나가 가로 넘침을 만들지 않게) */
		var placeAll = function () { if (mqPC.matches) gnbItems.forEach(function (li) { if ($('.header-sub', li)) placeSub(li); }); };
		window.addEventListener('resize', function () {
			var on = gnbItems.filter(function (x) { return x.classList.contains('is-on'); })[0];
			if (on && mqPC.matches) openGnb(on);
			placeAll();
		});
		placeAll();
		if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeAll);
		gnbItems.forEach(function (li) {
			if (!$('.header-sub', li)) return;
			li.addEventListener('mouseenter', function () { if (mqPC.matches) openGnb(li); });
			li.addEventListener('mouseleave', function () { if (mqPC.matches) closeGnbSoon(); });
			li.addEventListener('focusin', function () { if (mqPC.matches) openGnb(li); });
			li.addEventListener('focusout', function (e) { if (mqPC.matches && !li.contains(e.relatedTarget)) closeGnbSoon(); });
		});
		/* AX 테마 레이어: 2차 메뉴에 마우스/포커스 → 그 메뉴를 선택(.is-active, 하늘색)하고 오른쪽 이미지·3차 메뉴를 그 메뉴 것으로 교체.
		   레이어가 다시 열릴 때는 첫 메뉴로 되돌림 */
		$$('.header-sub--theme', header).forEach(function (sub) {
			var items = $$('.header-sub-list > li', sub);
			var pick = function (li) { items.forEach(function (x) { x.classList.toggle('is-active', x === li); }); };
			items.forEach(function (li) {
				var a = $('.header-sub-2nd', li);
				a.addEventListener('mouseenter', function () { if (mqPC.matches) pick(li); });
				li.addEventListener('focusin', function () { if (mqPC.matches) pick(li); });
			});
			var owner = sub.closest('.header-gnb-list > li');
			var reset = function () { window.setTimeout(function () { if (!owner.classList.contains('is-on')) pick(items[0]); }, 450); }; /* 닫힘(300ms 대기 + 페이드)이 끝난 뒤 */
			if (owner) { owner.addEventListener('mouseleave', reset); owner.addEventListener('focusout', reset); }
		});
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && header.classList.contains('is-gnb-on')) openGnb(null); });
		mqPC.addEventListener('change', function () { openGnb(null); });
		/* 현재 페이지 1뎁스 표시: <body data-gnb-current="2"> → 2번째 메뉴(.is-current) */
		var curIdx = parseInt(document.body.getAttribute('data-gnb-current'), 10);
		if (curIdx && gnbItems[curIdx - 1]) gnbItems[curIdx - 1].classList.add('is-current');

		var hdRaf = 0;
		var onScroll = function () {
			hdRaf = 0;
			header.classList.toggle('is-scrolled', window.scrollY > 10);
			header.classList.toggle('is-light', isSub || bgLight()); // 서브페이지는 항상 흰 GNB
		};
		var reqScroll = function () { if (!hdRaf) hdRaf = window.requestAnimationFrame(onScroll); };
		window.addEventListener('scroll', reqScroll, { passive: true });
		window.addEventListener('resize', reqScroll);
		onScroll();
		if (!btn) return;
		var closeTimer = 0;
		var setOpen = function (open) {
			var was = header.classList.contains('is-open');
			// 닫힐 때만 X → 햄버거 회전 연출(css .is-closing) 후 클래스 정리
			window.clearTimeout(closeTimer);
			header.classList.remove('is-closing');
			if (was && !open) {
				header.classList.add('is-closing');
				closeTimer = window.setTimeout(function () { header.classList.remove('is-closing'); }, 650);
			}
			header.classList.toggle('is-open', open);
			document.documentElement.classList.toggle('is-menu-open', open); // 뒤 페이지 스크롤 잠금
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
			btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
		};
		btn.addEventListener('click', function () { setOpen(!header.classList.contains('is-open')); });
		$$('.header-gnb a').forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
		/* 펼침메뉴 1뎁스 화살표: 하위메뉴 접기/펼치기(기본 펼침, 화살표 ^ = 펼침) */
		$$('.header-gnb-toggle').forEach(function (t) {
			var sub = document.getElementById(t.getAttribute('aria-controls'));
			if (!sub) return;
			t.addEventListener('click', function () {
				var open = t.getAttribute('aria-expanded') !== 'true';
				t.setAttribute('aria-expanded', open ? 'true' : 'false');
				sub.classList.toggle('is-collapsed', !open);
			});
		});
		// PC 폭으로 넓어지면 열린 메뉴 상태 정리(스크롤 잠금 해제)
		window.matchMedia('(min-width: 1025px)').addEventListener('change', function (e) { if (e.matches) setOpen(false); });
	}

	/* ---------- 서브페이지 Hero ----------
	   - 페이지 맨 위(히어로가 GNB 바로 아래)일 때 GNB 하단 1px 선 숨김(.is-line-hidden)
	   - 스크롤하면 히어로가 좌우 여백·라운드가 줄며 가로 100% 로 넓어지면서 위로 올라감(--hp: 0→1, 스크롤 EXPAND px 동안) */
	var subHero = null; // initSubHero 가 채움(본문 교체 시 현재 탭 변경용)

	function initSubHero() {
		var hero = $('.sub-hero');
		var header = $('[data-header]');
		var tab = hero && $('.sub-tab', hero);
		if (!hero || !header || !tab) return;
		var EXPAND = 220;
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		var raf = 0;
		var update = function () {
			raf = 0;
			var y = Math.max(0, window.scrollY);
			var p = reduce ? 0 : Math.min(1, y / EXPAND);
			p = 1 - Math.pow(1 - p, 2); // 처음엔 빠르게, 끝에서 부드럽게
			hero.style.setProperty('--hp', p.toFixed(4));
			header.classList.toggle('is-line-hidden', y < 5);
			// 탭 바(글래스 배경+3차 메뉴)가 GNB 아래에 닿으면 그 자리에 고정
			var tabTop = hero.getBoundingClientRect().bottom - tab.offsetHeight;
			hero.classList.toggle('is-tab-fixed', tabTop <= header.offsetHeight);
			moveInd(true); // 히어로 폭이 바뀌면 탭 위치도 바뀌므로 하늘색 배경 위치 다시 계산(애니메이션 없이 즉시)
		};
		/* PC(768↑): 3차 메뉴 호버 시 하늘색 평행사변형 배경이 따라 이동, 벗어나면 현재 탭으로 복귀 */
		var list = $('.sub-tab-list', tab);
		var links = $$('a', list);
		var active = $('a.is-active', list) || links[0];
		var target = active;
		var ind = document.createElement('span');
		ind.className = 'sub-tab-ind';
		ind.setAttribute('aria-hidden', 'true');
		tab.appendChild(ind);
		// 칸 폭을 굵은 글자 기준으로 고정(css a::after) → 선택 탭이 바뀌어도 메뉴명 위치가 움직이지 않음
		// 메뉴명을 span 으로 감쌈 → 모바일 하늘색 배경이 글자 폭 기준(좌우 일정 여백)으로 붙음(css .sub-tab-txt::before)
		links.forEach(function (a) {
			var t = a.textContent.trim();
			a.setAttribute('data-text', t);
			if (!$('.sub-tab-txt', a)) { var s = document.createElement('span'); s.className = 'sub-tab-txt'; s.textContent = t; a.textContent = ''; a.appendChild(s); }
		});
		// 글자 폭 = 칸 폭 - 좌우 여백(굵은 글자 기준이라 선택 여부와 상관없이 같은 값, transform 영향 없음)
		var textW = function (a) {
			var cs = window.getComputedStyle(a);
			return a.offsetWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
		};
		var IND_W = 175.78; // 첫 번째 메뉴 기준 배경 폭(피그마) → 좌우 여백 = (배경 폭 - 첫 메뉴 글자 폭) / 2
		// instant: 스크롤·리사이즈로 탭 위치만 바뀐 경우 → 따라 움직이는 애니메이션 없이 즉시 맞춤
		var moveInd = function (instant) {
			if (!target) return;
			// offset 값은 transform(탭 등장 이동)의 영향을 받지 않아 등장 중에도 최종 위치로 계산됨 → .sub-tab 기준까지 offsetLeft 누적
			var x = target.offsetWidth / 2;
			for (var el = target; el && el !== tab; el = el.offsetParent) x += el.offsetLeft;
			var pad = Math.max(34, (IND_W - textW(links[0])) / 2); // 최소 34px(피그마 글자 좌측 여백): 첫 메뉴명이 긴 경우(위탁운영 220px)도 글자가 배경 안에 들어옴
			if (instant === true) ind.style.transition = 'none';
			ind.style.setProperty('--x', x + 'px');
			ind.style.setProperty('--w', (textW(target) + pad * 2) + 'px');
			if (instant === true) { void ind.offsetWidth; ind.style.transition = ''; }
			links.forEach(function (a) { a.classList.toggle('is-on', a === target); });
		};
		var goTo = function (a) { target = a; moveInd(); };
		// 본문 교체(initSubPage) 후 현재 탭을 바꿈 → 하늘색 배경이 새 탭으로 미끄러져 이동
		subHero = {
			hero: hero, header: header, tab: tab, links: links,
			setActive: function (url) {
				var next = null;
				links.forEach(function (a) { if (a.href === url) next = a; });
				if (!next || next === active) return;
				links.forEach(function (a) {
					a.classList.toggle('is-active', a === next);
					if (a === next) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
				});
				hero.classList.add('is-swapped'); // 모바일: 새 탭 배경 등장을 지연 없이 바로
				active = next;
				goTo(next);
				showActive();
			}
		};
		// 모바일: 탭이 가로 스크롤되는 경우(메뉴명이 긴 위탁운영 등) 현재 탭이 보이도록 가운데로 스크롤
		var showActive = function () {
			if (tab.scrollWidth <= tab.clientWidth) return;
			var x = 0;
			for (var el = active; el && el !== tab; el = el.offsetParent) x += el.offsetLeft;
			tab.scrollLeft = x - (tab.clientWidth - active.offsetWidth) / 2;
		};
		showActive();
		window.addEventListener('load', showActive);
		links.forEach(function (a) {
			a.addEventListener('mouseenter', function () { goTo(a); });
			a.addEventListener('focus', function () { goTo(a); });
		});
		list.addEventListener('mouseleave', function () { goTo(active); });
		list.addEventListener('focusout', function (e) { if (!list.contains(e.relatedTarget)) goTo(active); });
		// 웹폰트 로드가 끝나면 탭 폭이 바뀔 수 있어 다시 맞춤
		if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveInd);
		window.addEventListener('load', moveInd);
		var req = function () { if (!raf) raf = window.requestAnimationFrame(update); };
		window.addEventListener('scroll', req, { passive: true });
		window.addEventListener('resize', req);
		update();
	}

	/* ---------- Clients 로고 마퀴 ----------
	   PC: 8개를 한 줄로 우→좌. 모바일(≤767): 4개씩 2열, 윗줄 우→좌 / 아랫줄 좌→우.
	   각 줄(ul)을 4번 이어 붙이고 CSS 가 한 줄 폭(25%)만큼 이동시켜 끊김 없이 반복한다. */
	function initClients() {
		var section = $('.clients');
		var pc = $('[data-clients]', section || document);
		if (!section || !pc) return;
		var src = $('.clients-list', pc);
		var items = $$('li', src);
		var repeat = function (track) {
			var ul = $('.clients-list', track);
			for (var i = 0; i < 3; i++) {
				var c = ul.cloneNode(true);
				c.setAttribute('aria-hidden', 'true');
				track.appendChild(c);
			}
		};
		// 모바일 2열 구성(원본 li 복제)
		var m = document.createElement('div');
		m.className = 'clients-m';
		m.setAttribute('aria-hidden', 'true');
		[items.slice(0, 4), items.slice(4)].forEach(function (row, n) {
			var track = document.createElement('div');
			track.className = 'clients-track' + (n === 1 ? ' is-ltr' : '');
			var ul = document.createElement('ul');
			ul.className = 'clients-list';
			row.forEach(function (li) { ul.appendChild(li.cloneNode(true)); });
			track.appendChild(ul);
			m.appendChild(track);
			repeat(track);
		});
		section.appendChild(m);
		repeat(pc);
		void section.offsetWidth; // 복제된 폭을 먼저 확정한 뒤 애니메이션 시작
		$$('.clients-track', section).forEach(function (t) { t.classList.add('is-run'); });
	}

	/* ---------- #2 Award 슬라이드(2장) : 페이징(이전/다음)으로 전환 ----------
	   전환 순서: ① 기존 슬라이드와 뒷배경 큰 글씨가 블러+투명으로 사라짐(OUT 450ms)
	             ② 새 슬라이드가 켜지고, 큰 글씨 → 위 오브젝트 → 태그/제목/설명 순으로 블러에서 선명해지며 등장(css animation) */
	/* 페이징 숫자 교체: 기존 숫자가 블러+투명으로 사라진 뒤 새 숫자가 선명해지며 나타난다(CSS .paging-now 트랜지션). */
	function setPagingNum(el, text) {
		if (!el || el.textContent === text) return;
		window.clearTimeout(el._swap);
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
		el.classList.add('is-swap');
		el._swap = window.setTimeout(function () {
			el.textContent = text;
			el.classList.remove('is-swap');
		}, 120);
	}

	function initAward() {
		var section = $('.award');
		var wrap = $('[data-award]', section || document);
		if (!section || !wrap) return;
		var slides = $$('[data-award-slide]', wrap);
		var title = $('.award-title', section);
		var paging = $('.award-paging', section);
		if (slides.length < 2 || !paging) return;
		var now = $('.paging-now', paging);
		var total = $('.paging-total', paging);
		var prev = $('.is-prev', paging);
		var next = $('.is-next', paging);
		var pad = function (n) { return (n < 10 ? '0' : '') + n; };
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		var OUT = 450;
		var INTERVAL = 5000; // 자동 전환 간격(등장 연출이 끝난 뒤 머무는 시간 포함)
		var cur = 0, busy = false, timer = 0, visible = false;
		if (total) total.textContent = pad(slides.length);
		var schedule = function () {
			window.clearTimeout(timer);
			if (!visible) return;
			timer = window.setTimeout(function () { go((cur + 1) % slides.length); }, INTERVAL);
		};

		var restart = function (el, cls) { // 같은 애니메이션 클래스를 다시 재생
			el.classList.remove(cls);
			void el.offsetWidth;
			el.classList.add(cls);
		};
		var show = function (n) {
			cur = n;
			slides.forEach(function (s, i) {
				s.classList.remove('is-leaving');
				s.classList.toggle('is-active', i === n);
			});
			setPagingNum(now, pad(n + 1));
			if (title) { title.classList.remove('is-out'); restart(title, 'is-in'); }
			schedule();
		};
		var go = function (n) {
			if (busy || n === cur) return;
			if (reduce) { show(n); return; }
			busy = true;
			slides[cur].classList.remove('is-active');
			slides[cur].classList.add('is-leaving');
			if (title) { title.classList.remove('is-in'); restart(title, 'is-out'); }
			window.setTimeout(function () { show(n); busy = false; }, OUT);
		};
		prev.addEventListener('click', function () { go((cur - 1 + slides.length) % slides.length); });
		next.addEventListener('click', function () { go((cur + 1) % slides.length); });
		// 섹션이 화면에 보일 때 마우스/포커스와 상관없이 계속 자동 전환
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(function (entries) {
				visible = entries[0].isIntersecting;
				schedule();
			}, { threshold: 0.5 }).observe(section);
		} else { visible = true; }
		// 첫 등장 연출은 섹션이 스크롤로 올라오기 시작할 때 바로 재생(그 전에는 숨김 상태로 대기)
		var started = false;
		var start = function () {
			if (started) return;
			started = true;
			section.classList.add('is-started');
			show(0);
		};
		if ('IntersectionObserver' in window) {
			var startIO = new IntersectionObserver(function (entries) {
				if (entries[0].isIntersecting) { start(); startIO.disconnect(); }
			}, { threshold: 0, rootMargin: '0px 0px -33% 0px' });
			startIO.observe(section);
		} else { start(); }
	}

	/* ---------- #3 AX 테마 탭 : 일정 시간마다 자동 전환 + 클릭 선택 ----------
	   패널이 바뀌면 오른쪽 세로 진행바가 이동하고, 패널 안 덩어리(.theme-line)가 --d 순서대로 아래→위로 등장한다.
	   섹션이 화면에 보이고 마우스/포커스가 없을 때만 자동으로 넘어간다. */
	function initTheme() {
		var root = $('[data-theme]');
		if (!root) return;
		var tabs = $$('[data-theme-tab]', root);
		var panels = $$('[data-theme-panel]', root);
		var INTERVAL = 6000;
		var cur = 0, timer = 0, visible = false, paused = false;

		panels.forEach(function (p) {
			$$('.theme-panel-en, .theme-panel-ko, .theme-qa > div, .theme-ax, .theme-agent', p).forEach(function (el, i) {
				el.classList.add('theme-line');
				el.style.setProperty('--d', i);
			});
		});

		/* 활성 탭 배경(::before)을 선택된 탭 위치로 이동 */
		var tabsEl = $('.theme-tabs', root);
		var placeHL = function () {
			var t = tabs[cur];
			if (!tabsEl || !t) return;
			tabsEl.style.setProperty('--hl-x', t.offsetLeft + 'px');
			tabsEl.style.setProperty('--hl-y', t.offsetTop + 'px');
			tabsEl.style.setProperty('--hl-w', t.offsetWidth + 'px');
			tabsEl.style.setProperty('--hl-h', t.offsetHeight + 'px');
			tabsEl.classList.add('is-measured');
		};
		var resizeRaf = 0;
		window.addEventListener('resize', function () {
			window.cancelAnimationFrame(resizeRaf);
			resizeRaf = window.requestAnimationFrame(function () {
				tabsEl.classList.remove('is-ready'); // 리사이즈 중에는 즉시 따라가게
				placeHL();
				window.requestAnimationFrame(function () { tabsEl.classList.add('is-ready'); });
			});
		});
		window.addEventListener('load', placeHL);

		var schedule = function () {
			window.clearTimeout(timer);
			if (!visible || paused) return;
			timer = window.setTimeout(function () { go((cur + 1) % tabs.length); }, INTERVAL);
		};
		var go = function (i) {
			cur = i;
			tabs.forEach(function (t, n) {
				t.classList.toggle('is-active', n === i);
				t.setAttribute('aria-selected', n === i ? 'true' : 'false');
			});
			panels.forEach(function (p, n) {
				var was = p.classList.contains('is-active');
				window.clearTimeout(p._leave);
				if (n === i) { p.classList.remove('is-leaving'); p.classList.add('is-active'); }
				else {
					p.classList.remove('is-active');
					if (was) { // 기존 내용은 위로 사라지게 잠시 남겨 둔다
						p.classList.add('is-leaving');
						p._leave = window.setTimeout(function () { p.classList.remove('is-leaving'); }, 900);
					}
				}
			});
			root.style.setProperty('--i', i);
			placeHL();
			schedule();
		};
		// 마우스 호버/포커스와 상관없이 계속 자동 전환(멈춤 없음)
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(function (entries) {
				visible = entries[0].isIntersecting;
				schedule();
			}, { threshold: 0.4 }).observe(root);
		} else { visible = true; }
		tabs.forEach(function (t, i) {
			t.addEventListener('click', function () { go(i); });
			t.addEventListener('keydown', function (e) {
				if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i); }
			});
		});
		go(0);
		// 첫 위치는 즉시 잡고, 그 뒤 이동부터 트랜지션을 켠다
		window.requestAnimationFrame(function () {
			window.requestAnimationFrame(function () { if (tabsEl) tabsEl.classList.add('is-ready'); });
		});
	}

	/* ---------- #4 서비스 : 슬라이드(#4-1~4) × 메뉴 ----------
	   다음: 현재 슬라이드의 다음 메뉴 → 마지막 메뉴 다음엔 다음 슬라이드의 첫 메뉴
	   이전: 반대 방향 (이전 슬라이드로 갈 땐 그 슬라이드의 마지막 메뉴)
	   모바일: 4개 슬라이드가 모두 보이고 각 슬라이드 안에서 메뉴만 바뀐다. */
	function initService() {
		var root = $('[data-service]');
		if (!root) return;
		var slides = $$('[data-service-slide]', root);
		var state = { slide: 0, items: slides.map(function () { return 0; }) };
		var pad = function (n) { return (n < 10 ? '0' : '') + n; };

		/* 이미지 맞춤(PC): 이미지는 1720px 카드 기준 px 고정 크기라 창이 좁아져 카드가 줄어도 그대로라 오른쪽이 잘렸다.
		   카드 폭 비율만큼 이미지도 줄이되, 기준점은 카드 중심(가장자리가 비지 않는 범위 안에서)으로 잡는다. */
		function fitImages() {
			slides.forEach(function (sl) {
				var card = $('.service-card', sl), img = $('.service-bg img', sl);
				if (!card || !img) return;
				if (isMobile()) {
					['--svc-tx', '--svc-ty', '--svc-k'].forEach(function (p) { sl.style.removeProperty(p); });
					sl._fit = null;
					return;
				}
				var w = card.offsetWidth, H = card.offsetHeight;
				var il = img.offsetLeft, it = img.offsetTop, iw = img.offsetWidth, ih = img.offsetHeight;
				var range = function (size, off, len, s) { // 기준점이 가질 수 있는 범위(이미지가 카드를 덮는 조건)
					return [(size - (off + len) * s) / (1 - s), (-off * s) / (1 - s)];
				};
				var k = Math.min(1, w / 1720), rx, ry;
				for (; k < 1; k += 0.005) {
					rx = range(w, il, iw, k); ry = range(H, it, ih, k);
					if (rx[0] <= rx[1] && ry[0] <= ry[1]) break;
				}
				if (k >= 1) { k = 1; rx = [0, 0]; ry = [0, 0]; }
				var clamp = function (v, r) { return Math.min(Math.max(v, r[0]), r[1]); };
				var x0 = clamp(w / 2, rx), y0 = clamp(H / 2, ry);
				var fit = { k: k, tx: (x0 - il) * (1 - k), ty: (y0 - it) * (1 - k) };
				sl._fit = fit;
				sl.style.setProperty('--svc-k', k.toFixed(4));
				sl.style.setProperty('--svc-tx', fit.tx.toFixed(2) + 'px');
				sl.style.setProperty('--svc-ty', fit.ty.toFixed(2) + 'px');
				/* 등장 시작(카드가 좌우 풀폭) 상태용: 이미지가 풀폭 카드를 다 덮도록 키우고, 화면상 중심은 최종 위치와 같게 둔다.
				   (이미지 폭이 카드보다 좁으면 등장 초반 오른쪽이 비어 보였음 — 특히 4번) */
				var W0 = (card.offsetParent || sl).clientWidth, c1 = card.offsetLeft;
				var k0 = Math.max(k, W0 / iw, H / ih), wS = iw * k0, hS = ih * k0;
				var cx = c1 + il + fit.tx + iw * k / 2, cy = it + fit.ty + ih * k / 2;
				var L0 = Math.min(0, Math.max(W0 - wS, cx - wS / 2)), T0 = Math.min(0, Math.max(H - hS, cy - hS / 2));
				sl.style.setProperty('--svc-k0', k0.toFixed(4));
				sl.style.setProperty('--svc-tx0', (L0 - il).toFixed(2) + 'px');
				sl.style.setProperty('--svc-ty0', (T0 - it).toFixed(2) + 'px');
			});
		}
		fitImages();
		var fitRaf = 0;
		window.addEventListener('resize', function () {
			window.cancelAnimationFrame(fitRaf);
			fitRaf = window.requestAnimationFrame(fitImages);
		});

		var lastItem = slides.map(function () { return 0; });

		function itemsOf(s) { return $$('[data-service-item]', slides[s]); }

		function render() {
			slides.forEach(function (el, s) {
				el.classList.toggle('is-active', s === state.slide);
				var menu = $$('.service-menu li', el);
				var descs = $$('.service-desc', el);
				menu.forEach(function (li, n) { li.classList.toggle('is-active', n === state.items[s]); });
				var changed = state.items[s] !== lastItem[s];
				lastItem[s] = state.items[s];
				descs.forEach(function (d, n) {
					var on = n === state.items[s];
					if (changed && d.classList.contains('is-active') && !on) { // 빠지는 설명: 왼쪽으로 사라짐
						d.classList.add('is-leaving');
						window.setTimeout(function () { d.classList.remove('is-leaving'); }, 300);
					}
					d.classList.toggle('is-active', on);
				});
				var more = $('.btn-more', el); // VIEW MORE 도 설명과 함께 사라졌다 다시 들어온다
				var cur = menu[state.items[s]] && $('[data-href]', menu[state.items[s]]); // 선택된 메뉴에 연결 페이지가 있으면 VIEW MORE 가 그 페이지로
				if (more) more.setAttribute('href', cur ? cur.getAttribute('data-href') : 'javascript:void(0)');
				if (changed && more && !reduce) {
					more.classList.remove('is-swap');
					void more.offsetWidth;
					more.classList.add('is-swap');
				}
				var now = $('.paging-now', el);
				if (now) now.textContent = pad(s + 1);
			});
		}

		/* 서비스 전환(PC): 현재 서비스 박스가 블러로 사라진 뒤(OUT), 다음 서비스 박스가 좌우 풀폭에서 원래 라운드 박스 크기로 줄어들며 등장(css service-card-in).
		   페이징 이전/다음은 메뉴 항목을 거치지 않고 바로 다음/이전 서비스로 이동한다. 모바일은 4개가 세로로 모두 보이므로 전환 없이 항목만 바꾼다. */
		var OUT = 450, ITEM_MS = 2500; // 메뉴 항목 하나를 보여주는 시간(4초 → 2.5초로 단축)
		var busy = false, timer = 0, visible = false, swapTimer = 0;
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		function schedule() {
			window.clearTimeout(timer);
			if (!visible) return;
			timer = window.setTimeout(tick, ITEM_MS);
		}
		/* 자동 진행: 왼쪽 메뉴와 오른쪽 내용이 항목 순서대로 넘어가고, 마지막 항목 다음에는 다음 서비스로 이동 */
		function tick() {
			if (isMobile()) {
				slides.forEach(function (el, s) { state.items[s] = (state.items[s] + 1) % itemsOf(s).length; });
				render();
				schedule();
				return;
			}
			var s = state.slide;
			if (state.items[s] < itemsOf(s).length - 1) { state.items[s]++; render(); schedule(); }
			else goSlide((s + 1) % slides.length); // 스크롤하지 않아도 메뉴 항목을 다 돌면 다음 서비스로
		}
		/* 박스가 풀폭·직각에서 원래 라운드 박스로 줄어들며 등장(css service-card-in). 이미지도 같은 비율로 커졌다 줄도록 배율과 기준점(카드 중심)을 계산한다.
		   페이징 이동 때와, 스크롤로 서비스 영역이 처음 보일 때 같이 쓴다. */
		function playEnter(sl) {
			var card = $('.service-card', sl), img = $('.service-bg img', sl), fit = sl._fit;
			if (card && img && fit && img.animate) {
				var w = card.offsetWidth, h = card.offsetHeight, il = img.offsetLeft, it = img.offsetTop;
				var full = document.documentElement.clientWidth;
				// 카드가 풀폭(full)일 때 이미지도 카드 중심 기준으로 f배 커졌다가 원래(맞춤) 크기로 돌아온다. 3% 여유를 둬 가장자리가 비지 않게 한다.
				var f = full / w * 1.03, d = (full - w) / 2;
				var ex = f * (fit.tx + il - w / 2) + w / 2 + d - il;
				var ey = f * (fit.ty + it - h / 2) + h / 2 - it;
				var from = 'translate(' + ex + 'px,' + ey + 'px) scale(' + (f * fit.k) + ')';
				var to = 'translate(' + fit.tx + 'px,' + fit.ty + 'px) scale(' + fit.k + ')';
				var an = img.animate([
					{ transform: from, offset: 0 },
					{ transform: from, offset: 0.2, easing: 'cubic-bezier(.65,0,.35,1)' },
					{ transform: to, offset: 1 }
				], { duration: 1300, easing: 'linear', fill: 'both' });
				an.onfinish = function () { an.cancel(); };
			}
			sl.classList.remove('is-entering');
			void sl.offsetWidth;
			sl.classList.add('is-entering');
		}

		function goSlide(target) {
			if (busy || target === state.slide) return;
			window.clearTimeout(timer);
			if (isMobile() || reduce) { state.slide = target; state.items[target] = 0; lastItem[target] = 0; render(); schedule(); return; }
			busy = true;
			var old = slides[state.slide];
			old.classList.remove('is-entering');
			old.classList.add('is-leaving');
			old.classList.remove('is-active');
			window.clearTimeout(swapTimer);
			swapTimer = window.setTimeout(function () {
				old.classList.remove('is-leaving');
				state.slide = target;
				state.items[target] = 0; lastItem[target] = 0; // 서비스가 바뀔 때는 설명 교체 연출을 켜지 않음
				render();
				playEnter(slides[target]);
				busy = false;
				schedule();
				if (pending !== null) { var t = pending; pending = null; goSlide(t); } // 전환 중에 스크롤로 다른 서비스 위치에 도착했으면 이어서 맞춘다
			}, OUT);
		}

		/* PC: 서비스 영역이 화면에 고정된 뒤 스크롤하면 1→2→3→4 로 전환되고, 4번을 지나야 #5 가 올라온다(위로 스크롤하면 반대로).
		   #5 위에 빈 스크롤 구간(#5 의 margin-top = 3.5단계)을 두어 그동안 서비스 영역이 고정돼 있고, 구간 안의 스크롤 위치로 보여줄 서비스를 정한다.
		   한 단계 = 화면 높이의 60%. 단계 중간(0.5, 1.5, 2.5)을 지날 때 다음 서비스로 바뀐다.
		   스크롤하지 않는 동안은 자동 진행(메뉴 항목을 다 돌면 다음 서비스)이 그대로 동작하고, 스크롤로 다른 단계에 들어설 때만 그 단계의 서비스로 맞춘다. */
		var section = root.closest('.service') || root;
		var nextSec = $('.main-page > .case');
		var STEP_RATE = 0.6, HOLD = slides.length - 0.5;
		var scrollMode = false, step = 0, scrollRaf = 0, lastIdx = -1, pending = null;
		function scrollBase() { // 구간이 시작되는(서비스가 고정되는) 스크롤 위치
			var gap = parseFloat(nextSec.style.marginTop) || 0;
			return window.scrollY + (nextSec.getBoundingClientRect().top - gap) - window.innerHeight;
		}
		function syncScroll() {
			if (!scrollMode) return;
			var p = (window.scrollY - scrollBase()) / step;
			if (p < 0) { lastIdx = -1; return; } // 아직 서비스 영역에 도착 전(다시 들어오면 1번부터)
			var t = Math.max(0, Math.min(slides.length - 1, Math.round(p)));
			if (t === lastIdx) return; // 같은 단계 안에서는 자동 진행을 방해하지 않음
			lastIdx = t;
			if (busy) pending = t; else goSlide(t);
		}
		function layoutScroll() {
			scrollMode = !!nextSec && !isMobile() && getComputedStyle(section).position === 'sticky';
			step = Math.round(window.innerHeight * STEP_RATE);
			if (nextSec) {
				if (scrollMode) nextSec.style.marginTop = Math.round(step * HOLD) + 'px';
				else nextSec.style.removeProperty('margin-top');
			}
			syncScroll();
		}
		/* 페이징 이전/다음: 스크롤 구간에서는 해당 서비스 위치로 스크롤해 이동(스크롤 위치와 화면이 어긋나지 않게) */
		function goTo(t) {
			goSlide(t);
			if (!scrollMode) return;
			window.scrollTo({ top: Math.round(scrollBase() + t * step), behavior: reduce ? 'auto' : 'smooth' });
		}

		slides.forEach(function (el, s) {
			$$('[data-service-item]', el).forEach(function (b, n) {
				b.addEventListener('click', function () {
					if (busy) return;
					state.slide = s; state.items[s] = n; render(); schedule();
				});
			});
			var p = $('[data-service-paging]', el);
			if (p) {
				$('.is-next', p).addEventListener('click', function () { goTo((state.slide + 1) % slides.length); });
				$('.is-prev', p).addEventListener('click', function () { goTo((state.slide - 1 + slides.length) % slides.length); });
			}
		});
		render();
		layoutScroll();
		window.addEventListener('scroll', function () {
			if (!scrollRaf) scrollRaf = window.requestAnimationFrame(function () { scrollRaf = 0; syncScroll(); });
		}, { passive: true });
		window.addEventListener('resize', layoutScroll);
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(function (entries) {
				visible = entries[0].isIntersecting;
				schedule();
			}, { threshold: 0.3 }).observe(root);
			/* 스크롤로 서비스 박스가 처음 보일 때도 페이징 이동처럼 풀폭·직각 → 라운드 박스로 등장(PC). 그 전까지 박스는 css 에서 숨김(.service:not(.is-svc-in)) */
			var firstCard = $('.service-card', slides[state.slide]);
			var enterIo = new IntersectionObserver(function (entries) {
				if (!entries[0].isIntersecting) return;
				enterIo.disconnect();
				root.classList.add('is-svc-in');
				if (!isMobile() && !reduce) playEnter(slides[state.slide]);
			}, { threshold: 0.35 });
			if (firstCard) enterIo.observe(firstCard); else root.classList.add('is-svc-in');
		} else { visible = true; root.classList.add('is-svc-in'); schedule(); }
	}

	/* ---------- 케이스 슬라이더 (임시: 모바일은 가로 스크롤, PC 는 버튼으로 이동) ---------- */
	function initCase() {
		var track = $('[data-case-track]');
		var paging = $('.case-paging');
		if (!track || !paging) return;
		var list = $('.case-list', track);
		if (!list) return;
		var count = $$('.case-card', list).length; // 복제 전 카드 수
		var now = $('.paging-now', paging), total = $('.paging-total', paging);
		var idx = 0;
		var pad = function (n) { return (n < 10 ? '0' : '') + n; };
		if (total) total.textContent = pad(count);
		var setNow = function () { setPagingNum(now, pad(idx + 1)); };
		/* 카드가 적어 오른쪽이 비지 않도록 한 벌 복제. 한 칸씩 우→좌로 이동하고, 맨 왼쪽 카드는 왼쪽으로 사라진 뒤 맨 뒤로 보낸다. */
		$$('.case-card', list).forEach(function (c) {
			var k = c.cloneNode(true);
			k.setAttribute('aria-hidden', 'true');
			list.appendChild(k);
		});
		var DUR = 700, INTERVAL = 3500;
		var busy = false, timer = 0, visible = false;
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		var stepW = function () {
			var card = $('.case-card', list);
			return card ? card.offsetWidth + parseFloat(getComputedStyle(list).columnGap || getComputedStyle(list).gap || 0) : 300;
		};
		var schedule = function () {
			window.clearTimeout(timer);
			if (!visible || reduce || !ready) return; // 첫 펼쳐짐 전에는 자동 이동하지 않음
			timer = window.setTimeout(function () { move(1); }, INTERVAL);
		};
		var move = function (dir) {
			if (busy) return;
			busy = true;
			window.clearTimeout(timer);
			idx = (idx + dir + count) % count;
			setNow();
			var w = stepW();
			var done = function () {
				list.style.transition = 'none';
				if (dir > 0) list.appendChild(list.firstElementChild);
				list.style.transform = 'none';
				void list.offsetWidth;
				list.style.transition = '';
				busy = false;
				schedule();
			};
			if (dir > 0) {
				list.style.transition = 'transform ' + DUR + 'ms cubic-bezier(.65,0,.35,1)';
				void list.offsetWidth;
				list.style.transform = 'translateX(' + (-w) + 'px)';
			} else { // 이전: 맨 뒤 카드를 앞에 두고 오른쪽으로 한 칸 밀어 넣는다
				list.style.transition = 'none';
				list.insertBefore(list.lastElementChild, list.firstElementChild);
				list.style.transform = 'translateX(' + (-w) + 'px)';
				void list.offsetWidth;
				list.style.transition = 'transform ' + DUR + 'ms cubic-bezier(.65,0,.35,1)';
				list.style.transform = 'none';
			}
			window.setTimeout(done, reduce ? 0 : DUR + 30);
		};
		/* 첫 등장(우리은행 Dream 페이지 썸네일 방식): 목록이 오른쪽으로 밀려 있고 첫 카드만 제 폭, 나머지는 절반 폭(내용 숨김)으로 대기(.is-compact)
		   → #5 영역이 80% 정도 보이면 목록이 왼쪽으로 미끄러지며 카드들이 제 폭으로 늘어난다.
		   펼쳐짐이 끝나야(ready) 자동 이동·이전/다음 버튼이 동작한다. */
		var section = track.closest('.case') || track;
		var VISIBLE = 0.8, EXPAND_DELAY = 200, EXPAND_MS = 1500;
		var ready = reduce, spreading = false;
		function fullyVisible() { // #5 영역이 80% 이상 보이면(영역이 화면보다 크면 화면 높이 기준)
			var vh = window.innerHeight, r = section.getBoundingClientRect();
			var seen = Math.min(r.bottom, vh) - Math.max(r.top, 0);
			return seen >= Math.min(r.height, vh) * VISIBLE;
		}
		function spread() {
			spreading = true;
			window.setTimeout(function () { track.classList.remove('is-compact'); }, EXPAND_DELAY);
			window.setTimeout(function () {
				spreading = false; ready = true;
				schedule();
			}, EXPAND_DELAY + EXPAND_MS);
		}
		function checkSpread() { if (!ready && !spreading && fullyVisible()) spread(); }
		if (!ready) {
			track.classList.add('is-compact');
			window.addEventListener('scroll', checkSpread, { passive: true });
			window.addEventListener('resize', checkSpread);
			checkSpread();
		}
		$('.is-next', paging).addEventListener('click', function () { if (ready) move(1); });
		$('.is-prev', paging).addEventListener('click', function () { if (ready) move(-1); });
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(function (entries) {
				visible = entries[0].isIntersecting;
				schedule();
			}, { threshold: 0.3 }).observe(track);
		} else { visible = true; schedule(); }
	}

	/* 푸터: 검정 영역이 스크롤로 올라와 보이기 시작하면 큰 K·BRAIN 로고를 등장시킨다(한 번만). */
	function initFooter() {
		var footer = $('.footer');
		var top = footer && $('.footer-top', footer);
		if (!footer || !top) return;
		if (!('IntersectionObserver' in window)) { footer.classList.add('is-in', 'is-footer'); return; }
		var io = new IntersectionObserver(function (entries) {
			if (entries[0].isIntersecting) { footer.classList.add('is-in'); io.disconnect(); }
		}, { threshold: 0, rootMargin: '0px 0px -15% 0px' });
		io.observe(top);
		// 맨 위로 버튼: 푸터(검정 영역)가 화면에 들어와 있는 동안만 표시
		new IntersectionObserver(function (entries) {
			footer.classList.toggle('is-footer', entries[0].isIntersecting);
		}, { threshold: 0 }).observe(top);
	}

	/* #3 AX 테마 ~ #6 뉴스: 스크롤로 올라오면 아래에서 위로 떠오르며 나타난다(한 번만). */
	function initReveal() {
		var els = $$('.theme, .service, .case, .news');
		if (!els.length || !('IntersectionObserver' in window)) return;
		var io = new IntersectionObserver(function (entries) {
			entries.forEach(function (e) {
				if (e.isIntersecting) { e.target.classList.add('is-revealed'); io.unobserve(e.target); }
			});
		}, { threshold: 0, rootMargin: '0px 0px -15% 0px' });
		els.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
	}

	/* 서브페이지 본문: 요소들이 화면에 들어오면 아래에서 위로 순서대로 떠오른다(한 번만).
	   같이 들어온 요소끼리는 0.12초씩 차례로. 썸네일 묶음(.svc-cards)은 가운데 겹쳐 있다가 좌우 제자리로 펼쳐짐(css) */
	function initSubReveal(root) {
		var els = $$('.svc-sec :is(.svc-head-title, .svc-head-lead, .svc-cards, .svc-case, .svc-offer-title, .svc-offer-list > li)', root);
		if (!els.length || !('IntersectionObserver' in window)) return;
		var io = new IntersectionObserver(function (entries) {
			var ins = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
			ins.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; }); // 문서 순서대로
			ins.forEach(function (el, i) {
				el.style.setProperty('--sr-delay', (i * .12) + 's');
				el.classList.add('is-in');
				io.unobserve(el);
			});
		}, { threshold: 0, rootMargin: '0px 0px -10% 0px' });
		els.forEach(function (el) { el.classList.add('sr'); io.observe(el); });
	}

	/* 서브페이지 3차 메뉴(탭) 이동: 페이지 전체를 새로 열지 않고 다음 페이지의 본문(.sub-content)만 가져와 바꿔 끼운다.
	   히어로(제목·탭 바)는 그대로 → 하늘색 배경이 새 탭으로 이동. 주소는 history 로 바꿔 새로고침·뒤로가기·링크 공유가 그대로 동작.
	   헤더 GNB 의 같은 페이지 링크도 같은 방식. 가져오기에 실패하면 평소처럼 페이지 이동 */
	function initSubPage() {
		if (!subHero || !window.fetch || !window.DOMParser || !history.pushState) return;
		var main = $('#container');
		if (!main || !$('.sub-content', main)) return;
		var urls = subHero.links.map(function (a) { return a.href; });
		var cache = {};
		var busy = false;
		var load = function (url) {
			if (!cache[url]) {
				cache[url] = fetch(url, { credentials: 'same-origin' }).then(function (r) {
					if (!r.ok) throw new Error(r.status);
					return r.text();
				}).catch(function (e) { cache[url] = null; throw e; });
			}
			return cache[url];
		};
		var wait = function (ms) { return new Promise(function (r) { window.setTimeout(r, ms); }); };
		var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		var swap = function (url, push) {
			if (busy) return;
			if (push && url === location.href) return;
			var cur = $('.sub-content', main);
			busy = true;
			subHero.setActive(url); // 탭 표시는 바로 이동
			cur.classList.add('is-leaving');
			Promise.all([load(url), wait(reduce ? 0 : 250)]).then(function (res) {
				var doc = new DOMParser().parseFromString(res[0], 'text/html');
				var next = doc.querySelector('#container .sub-content');
				if (!next) throw new Error('no content');
				next = document.importNode(next, true);
				// 탭 바가 고정될 만큼 내려와 있었다면 새 본문 시작이 탭 바 바로 아래 오도록 즉시 맞춤(그보다 위면 그대로)
				var fixedH = subHero.header.offsetHeight + subHero.tab.offsetHeight;
				var top = cur.getBoundingClientRect().top + window.scrollY - fixedH;
				cur.parentNode.replaceChild(next, cur);
				if (push) history.pushState({ sub: 1 }, '', url);
				document.title = doc.title;
				if (window.scrollY > top) window.scrollTo(0, top);
				initSubReveal(next);
				if (iconSnapWatch) iconSnapWatch(next);
				var h = $('h3', next);
				if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
				busy = false;
			}).catch(function () { location.href = url; });
		};
		var match = function (a) {
			if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return false;
			return urls.indexOf(a.href) !== -1;
		};
		document.addEventListener('click', function (e) {
			if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
			var a = e.target.closest && e.target.closest('a');
			if (!match(a)) return;
			if (subHero.header.classList.contains('is-open')) return; // 모바일 전체 메뉴에서 누른 경우는 평소처럼 이동
			e.preventDefault();
			swap(a.href, true);
		});
		// 탭에 마우스를 올리면 미리 받아 두어 클릭 시 바로 바뀌게
		subHero.links.forEach(function (a) {
			a.addEventListener('mouseenter', function () { if (a.href !== location.href) load(a.href).catch(function () {}); });
		});
		history.replaceState({ sub: 1 }, '', location.href);
		window.addEventListener('popstate', function (e) {
			if (e.state && e.state.sub && urls.indexOf(location.href) !== -1) swap(location.href, false);
		});
	}

	/* 제공 서비스 아이콘(얇은 선 SVG): 글자 폭에 따라 칸 위치가 소수점(예: 206.88px)에 놓이면
	   선이 픽셀 사이에 걸쳐 번지고 찌글거려 보인다 → 화면 픽셀 경계에 딱 맞도록 남는 소수점만큼 살짝 옮긴다 */
	var iconSnapWatch = null; // 본문 교체 후 새 아이콘 등록용

	function initIconSnap() {
		if (!$('.svc-offer-ico')) return;
		var snap = function () {
			var dpr = window.devicePixelRatio || 1;
			$$('.svc-offer-ico').forEach(function (img) {
				img.style.translate = '';
				var r = img.getBoundingClientRect();
				var dx = Math.round(r.left * dpr) / dpr - r.left, dy = Math.round(r.top * dpr) / dpr - r.top;
				if (Math.abs(dx) > .01 || Math.abs(dy) > .01) img.style.translate = dx.toFixed(3) + 'px ' + dy.toFixed(3) + 'px';
			});
		};
		var raf = 0;
		var queue = function () { if (!raf) raf = window.requestAnimationFrame(function () { raf = 0; snap(); }); };
		iconSnapWatch = function (root) {
			$$('.svc-offer-ico', root).forEach(function (img) {
				if (!img.complete) img.addEventListener('load', queue);
				img.parentNode.addEventListener('transitionend', queue); // 등장(떠오름)이 끝난 뒤 위치 기준으로 다시
			});
			queue();
		};
		iconSnapWatch(document);
		window.addEventListener('resize', queue);
		window.addEventListener('load', queue);
		if (document.fonts && document.fonts.ready) document.fonts.ready.then(queue);
		queue();
	}

	/* PC: #2(어워드)+고객사 로고가 브라우저 한 화면을 가득 채우도록 높이/배율을 맞추고(--award-h, --award-k),
	   #2·#3 이 화면보다 클 때 아래 끝이 보일 때까지만 올라가고 멈추도록 sticky top 값을 계산한다(--stage-top, --theme-top). #3 이 위로 덮고, 다시 #4 가 #3 을 덮는다. */
	function initStages() {
		var stage = $('.stage-2');
		var sticks = $$('.theme, .service, .case, .news'); // 화면보다 크면 아래 끝이 보일 때까지만 올라가고 멈춘다
		var CLIENTS_H = 230, DESIGN_H = 1000, MIN_AWARD = 560;
		var apply = function () {
			var vh = window.innerHeight;
			if (isMobile()) {
				if (stage) ['--award-h', '--award-k', '--stage-top'].forEach(function (k) { stage.style.removeProperty(k); });
				sticks.forEach(function (el) { el.style.removeProperty('--stick-top'); });
				return;
			}
			if (stage) {
				var h = Math.max(MIN_AWARD, vh - CLIENTS_H);
				stage.style.setProperty('--award-h', h + 'px');
				stage.style.setProperty('--award-k', Math.min(1, h / DESIGN_H).toFixed(4));
				stage.style.setProperty('--stage-top', Math.min(0, vh - (h + CLIENTS_H)) + 'px');
			}
			sticks.forEach(function (el) { el.style.setProperty('--stick-top', Math.min(0, vh - el.offsetHeight) + 'px'); });
		};
		apply();
		window.addEventListener('resize', apply);
		if ('ResizeObserver' in window) { var ro = new ResizeObserver(apply); sticks.forEach(function (el) { ro.observe(el); }); }
	}

	/* PC: 다음 영역이 올라와 화면 중간쯤까지 덮으면, 그때부터 덮이는 영역도 스크롤의 절반 속도로 천천히 위로 올라간다. 다음 영역이 멈추면(sticky) 같이 멈춘다.
	   #2(stage-2) ← #3, #3 ← #4, #4 ← #5, #5 ← #6. 고정(sticky)이 아닌 구간(예: 768~1023 의 #3)은 그냥 스크롤되므로 제외. */
	function initStageDrift() {
		var order = $$('.stage-2, .main-page > .theme, .main-page > .service, .main-page > .case, .main-page > .news');
		if (order.length < 2) return;
		var pairs = [];
		for (var n = 0; n < order.length - 1; n++) pairs.push([order[n], order[n + 1]]);
		var RATE = 0.5, raf = 0;
		var update = function () {
			raf = 0;
			var mobile = isMobile(), vh = window.innerHeight;
			pairs.forEach(function (p) {
				var el = p[0], next = p[1];
				if (mobile || getComputedStyle(el).position !== 'sticky') { el.style.removeProperty('transform'); return; }
				var shift = Math.max(0, vh / 2 - next.getBoundingClientRect().top) * RATE; // 다음 영역 윗변이 화면 중간을 지난 만큼의 절반
				el.style.transform = shift ? 'translate3d(0,' + (-shift).toFixed(1) + 'px,0)' : '';
			});
		};
		var req = function () { if (!raf) raf = window.requestAnimationFrame(update); };
		window.addEventListener('scroll', req, { passive: true });
		window.addEventListener('resize', req);
		update();
	}

	function init() {
		initHeroVideo();
		initVisual();
		initHeroStack();
		initAward();
		initClients();
		initHeader();
		initSubHero();
		initTheme();
		initService();
		initCase();
		initFooter();
		initReveal();
		initSubReveal();
		initIconSnap();
		initSubPage();
		initStages();
		initStageDrift();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
