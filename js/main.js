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

	/* ---------- #3 AX 테마 탭 ---------- */
	function initTheme() {
		var root = $('[data-theme]');
		if (!root) return;
		var tabs = $$('[data-theme-tab]', root);
		var panels = $$('[data-theme-panel]', root);
		var go = function (i) {
			tabs.forEach(function (t, n) {
				t.classList.toggle('is-active', n === i);
				t.setAttribute('aria-selected', n === i ? 'true' : 'false');
			});
			panels.forEach(function (p, n) { p.classList.toggle('is-active', n === i); });
			root.style.setProperty('--i', i);
		};
		tabs.forEach(function (t, i) {
			t.addEventListener('click', function () { go(i); });
			t.addEventListener('keydown', function (e) {
				if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i); }
			});
		});
		go(0);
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
		var step = function (dir) {
			var card = $('.case-card', track);
			var w = card ? card.offsetWidth + (isMobile() ? 20 : 30) : 300;
			track.scrollBy({ left: dir * w, behavior: 'smooth' });
		};
		$('.is-next', paging).addEventListener('click', function () { step(1); });
		$('.is-prev', paging).addEventListener('click', function () { step(-1); });
	}

	function init() {
		initHeroVideo();
		initHeader();
		initTheme();
		initService();
		initCase();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
