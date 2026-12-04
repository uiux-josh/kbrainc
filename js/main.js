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
		if (!slides.length || slides.length !== bars.length) return;
		var cur = 0;
		var busy = false;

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
			bars.forEach(function (b, i) {
				b.classList.remove('is-active');
				b.classList.toggle('is-done', i < n);
			});
			void root.offsetWidth; // 애니메이션 재시작
			bars[n].classList.add('is-active');
			if (slides[n].querySelector('.visual-num')) runCount();
		}

		function go(n) {
			if (busy || n === cur) return;
			busy = true;
			slides[cur].classList.add('is-leaving');
			setTimeout(function () { show(n); busy = false; }, 450);
		}

		bars.forEach(function (bar, i) {
			$('i', bar).addEventListener('animationend', function () {
				if (i === cur) go((cur + 1) % slides.length);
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
		var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 10); };
		window.addEventListener('scroll', onScroll, { passive: true });
		onScroll();
		if (!btn) return;
		var setOpen = function (open) {
			header.classList.toggle('is-open', open);
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
			btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
		};
		btn.addEventListener('click', function () { setOpen(!header.classList.contains('is-open')); });
		$$('.header-gnb a').forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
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
		}, 220);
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

		function itemsOf(s) { return $$('[data-service-item]', slides[s]); }

		function render() {
			slides.forEach(function (el, s) {
				el.classList.toggle('is-active', s === state.slide);
				var menu = $$('.service-menu li', el);
				var descs = $$('.service-desc', el);
				menu.forEach(function (li, n) { li.classList.toggle('is-active', n === state.items[s]); });
				descs.forEach(function (d, n) { d.classList.toggle('is-active', n === state.items[s]); });
				var now = $('.paging-now', el);
				if (now) now.textContent = pad(s + 1);
			});
		}

		function next() {
			var s = state.slide, n = itemsOf(s).length;
			if (state.items[s] < n - 1) { state.items[s]++; }
			else if (s < slides.length - 1) { state.slide++; state.items[state.slide] = 0; }
			else { state.slide = 0; state.items[0] = 0; }
			render();
		}
		function prev() {
			var s = state.slide;
			if (state.items[s] > 0) { state.items[s]--; }
			else if (s > 0) { state.slide--; state.items[state.slide] = itemsOf(state.slide).length - 1; }
			else { state.slide = slides.length - 1; state.items[state.slide] = itemsOf(state.slide).length - 1; }
			render();
		}

		slides.forEach(function (el, s) {
			$$('[data-service-item]', el).forEach(function (b, n) {
				b.addEventListener('click', function () { state.slide = s; state.items[s] = n; render(); });
			});
			var p = $('[data-service-paging]', el);
			if (p) {
				$('.is-next', p).addEventListener('click', next);
				$('.is-prev', p).addEventListener('click', prev);
			}
		});
		render();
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
			if (!visible || reduce) return;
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
		$('.is-next', paging).addEventListener('click', function () { move(1); });
		$('.is-prev', paging).addEventListener('click', function () { move(-1); });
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

	function init() {
		initHeroVideo();
		initVisual();
		initHeroStack();
		initAward();
		initClients();
		initHeader();
		initTheme();
		initService();
		initCase();
		initFooter();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
