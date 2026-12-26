/* sb_infinite_scroll */
(function infinite_scroll_main() {
    'use strict';

    var config = window.__sbInfiniteScrollConfig || window.__infiniteScrollConfig || {};
    var enabled = config.enabled === true;
    var triggerDistance = parseInt(config.triggerDistance) || 100;
    var autoLoad = config.autoLoad !== false;
    var mobileAutoLoad = config.mobileAutoLoad === true;
    var isMobile = window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
    if (isMobile && !mobileAutoLoad) autoLoad = false;

    if (!enabled) return;

    var list = document.querySelector('.main-panel > ul.post-list');
    var pagination = document.querySelector('.pagination-bar');
    if (!list || !pagination) return;

    var paramsForAction = new URLSearchParams(window.location.search);
    var pathParts = window.location.pathname.split('/').filter(Boolean);
    var prettyRoute = pathParts[0] || '';
    var action = paramsForAction.get('a') || (prettyRoute && prettyRoute !== 'index.php' ? prettyRoute : 'home');
    if (action !== 'home' || paramsForAction.get('q')) return;

    var currentPage = parseInt(new URLSearchParams(window.location.search).get('p')) || 1;
    var loadedPages = {};
    loadedPages[currentPage] = true;
    var seenTopicKeys = {};

    var isLoading = false;
    var hasMore = true;
    var loaderEl = null;
    var triggerEl = null;
    var restoredState = false;
    var stateVersion = 1;
    var stateMaxAge = 6 * 60 * 60 * 1000;

    function stateStorageKey() {
        var url = new URL(window.location.href);
        url.hash = '';
        url.searchParams.delete('p');
        return 'sb_infinite_scroll_state_v' + stateVersion + ':' + url.pathname + '?' + url.searchParams.toString();
    }

    function navigationIsHistoryTraversal() {
        try {
            var entries = performance.getEntriesByType && performance.getEntriesByType('navigation');
            if (entries && entries[0]) return entries[0].type === 'back_forward';
            if (performance.navigation) return performance.navigation.type === 2;
            return history.state && history.state.sbInfiniteScrollEntry === stateStorageKey();
        } catch (e) {
            return false;
        }
    }

    function markHistoryEntry() {
        try {
            var state = history.state && typeof history.state === 'object' ? history.state : {};
            if (state.sbInfiniteScrollEntry === stateStorageKey()) return;
            var nextState = {};
            Object.keys(state).forEach(function(key) { nextState[key] = state[key]; });
            nextState.sbInfiniteScrollEntry = stateStorageKey();
            history.replaceState(nextState, document.title, window.location.href);
        } catch (e) {}
    }

    function visibleTopicAnchor() {
        var items = list.querySelectorAll('.post-item');
        for (var i = 0; i < items.length; i++) {
            var rect = items[i].getBoundingClientRect();
            if (rect.bottom > 0) {
                return { key: topicKey(items[i]), top: rect.top };
            }
        }
        return null;
    }

    function saveState() {
        try {
            var state = {
                version: stateVersion,
                savedAt: Date.now(),
                listHtml: list.innerHTML,
                paginationHtml: pagination.innerHTML,
                currentPage: currentPage,
                loadedPages: loadedPages,
                hasMore: hasMore,
                scrollY: window.pageYOffset || document.documentElement.scrollTop || 0,
                anchor: visibleTopicAnchor()
            };
            sessionStorage.setItem(stateStorageKey(), JSON.stringify(state));
        } catch (e) {
            console.warn('Infinite Scroll: Failed to save navigation state', e);
        }
    }

    function readStoredState() {
        if (!navigationIsHistoryTraversal()) return null;
        try {
            var raw = sessionStorage.getItem(stateStorageKey());
            if (!raw) return null;
            var state = JSON.parse(raw);
            if (!state || state.version !== stateVersion || !state.listHtml) return null;
            if (!state.savedAt || Date.now() - state.savedAt > stateMaxAge) {
                sessionStorage.removeItem(stateStorageKey());
                return null;
            }
            return state;
        } catch (e) {
            return null;
        }
    }

    function restoreStoredState() {
        var state = readStoredState();
        if (!state) return false;
        list.innerHTML = state.listHtml;
        if (typeof state.paginationHtml === 'string') pagination.innerHTML = state.paginationHtml;
        currentPage = Math.max(1, parseInt(state.currentPage) || 1);
        loadedPages = state.loadedPages && typeof state.loadedPages === 'object' ? state.loadedPages : {};
        loadedPages[currentPage] = true;
        hasMore = state.hasMore !== false;
        restoreStoredState.position = {
            scrollY: Math.max(0, parseInt(state.scrollY) || 0),
            anchor: state.anchor || null
        };
        return true;
    }

    function restoreScrollPosition() {
        var position = restoreStoredState.position;
        if (!position) return;
        var applyPosition = function() {
            var target = position.scrollY;
            if (position.anchor && position.anchor.key) {
                var items = list.querySelectorAll('.post-item');
                for (var i = 0; i < items.length; i++) {
                    if (topicKey(items[i]) === position.anchor.key) {
                        target = (window.pageYOffset || document.documentElement.scrollTop || 0)
                            + items[i].getBoundingClientRect().top - position.anchor.top;
                        break;
                    }
                }
            }
            window.scrollTo(0, Math.max(0, target));
        };
        requestAnimationFrame(function() {
            applyPosition();
            setTimeout(applyPosition, 60);
            setTimeout(applyPosition, 250);
            setTimeout(applyPosition, 700);
        });
    }

    function createLoader() {
        var div = document.createElement('div');
        div.className = 'infinite-scroll-loader';
        div.innerHTML = '<span class="spinner"></span> 加载中...';
        return div;
    }

    function createEndMessage() {
        var div = document.createElement('div');
        div.className = 'infinite-scroll-end';
        div.textContent = '没有更多内容了';
        return div;
    }

    function createErrorButton() {
        var div = document.createElement('div');
        div.className = 'infinite-scroll-error';
        div.textContent = '加载失败，点击重试';
        div.addEventListener('click', function() {
            loadNextPage();
        });
        return div;
    }

    function createTriggerButton() {
        var div = document.createElement('div');
        div.className = 'infinite-scroll-trigger';
        var btn = document.createElement('button');
        btn.textContent = '加载更多';
        btn.addEventListener('click', function() {
            loadNextPage();
        });
        div.appendChild(btn);
        if (isMobile && !mobileAutoLoad) {
            var hint = document.createElement('div');
            hint.className = 'infinite-scroll-sidebar-hint';
            hint.textContent = '移动端已关闭自动加载，方便继续下滑查看侧边栏';
            div.appendChild(hint);
        }
        return div;
    }

    function cleanup() {
        var existing = document.querySelectorAll('.infinite-scroll-loader, .infinite-scroll-end, .infinite-scroll-error, .infinite-scroll-trigger');
        existing.forEach(function(el) { el.remove(); });
    }

    function topicKey(item) {
        if (!item || !item.querySelector) return '';
        var title = item.querySelector('.post-title');
        var href = title ? (title.getAttribute('href') || '') : '';
        if (href) return href.replace(/([?&])replyid=[^&]*/g, '').replace(/([?&])p=[^&]*/g, '');
        return (title ? title.textContent.trim() : '') + '|' + item.textContent.trim().slice(0, 80);
    }

    function seedSeenTopicKeys() {
        Array.from(list.children).forEach(function(item) {
            if (!item.matches || !item.matches('.post-item')) return;
            var key = topicKey(item);
            if (key) seenTopicKeys[key] = true;
        });
    }

    function showLoader() {
        cleanup();
        loaderEl = createLoader();
        pagination.parentNode.insertBefore(loaderEl, pagination);
        hidePagination();
    }

    function showEnd() {
        cleanup();
        var end = createEndMessage();
        pagination.parentNode.insertBefore(end, pagination);
        hidePagination();
    }

    function showError() {
        cleanup();
        var err = createErrorButton();
        pagination.parentNode.insertBefore(err, pagination);
        hidePagination();
    }

    function hidePagination() {
        pagination.classList.add('sb-infinite-scroll-pagination-hidden');
        pagination.setAttribute('aria-hidden', 'true');
    }

    function showTrigger() {
        cleanup();
        triggerEl = createTriggerButton();
        pagination.parentNode.insertBefore(triggerEl, pagination);
        hidePagination();
    }

    function extractItems(html) {
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        var newList = tmp.querySelector('ul.post-list');
        if (!newList) return [];
        return Array.from(newList.children);
    }

    function extractPagination(html) {
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        var newPagination = tmp.querySelector('.pagination-bar');
        return newPagination ? newPagination.innerHTML : '';
    }

    function hasNextPage(html) {
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        var pag = tmp.querySelector('.pagination-bar');
        if (!pag) return false;
        var links = pag.querySelectorAll('a');
        for (var i = 0; i < links.length; i++) {
            if (links[i].textContent.trim() === '下一页') {
                return true;
            }
        }
        var pageNums = pag.querySelectorAll('a, span');
        for (var i = 0; i < pageNums.length; i++) {
            var num = parseInt(pageNums[i].textContent);
            if (num > currentPage) return true;
        }
        return false;
    }

    function nextUnloadedPage() {
        var page = currentPage + 1;
        while (loadedPages[page]) page++;
        return page;
    }

    function getPageUrl(page) {
        var url = new URL(window.location.href);
        var params = url.searchParams;
        params.set('p', page);
        return url.toString();
    }

    function notifyTopicListUpdated(items, page) {
        var detail = { list: list, items: items, page: page, source: 'sb_infinite_scroll' };
        if (typeof window.homeKeywordFilterApply === 'function') {
            try { window.homeKeywordFilterApply(items); } catch (e) {}
        }
        if (typeof CustomEvent === 'function') {
            document.dispatchEvent(new CustomEvent('sb:topic-list-updated', { detail: detail }));
            document.dispatchEvent(new CustomEvent('topic-list-updated', { detail: detail }));
        }
    }

    function loadNextPage() {
        if (isLoading || !hasMore) return;
        isLoading = true;
        showLoader();

        var nextPage = nextUnloadedPage();
        var url = getPageUrl(nextPage);
        fetch(url, {
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        })
        .then(function(response) {
            if (!response.ok) throw new Error('Network response was not ok');
            return response.text();
        })
        .then(function(html) {
            var items = extractItems(html);
            if (items.length === 0) {
                hasMore = false;
                showEnd();
                return;
            }

            var newItems = [];
            items.forEach(function(item) {
                var key = topicKey(item);
                if (key && seenTopicKeys[key]) return;
                if (key) seenTopicKeys[key] = true;
                newItems.push(item);
            });

            if (newItems.length > 0) {
                var fragment = document.createDocumentFragment();
                newItems.forEach(function(item) {
                    fragment.appendChild(item);
                });
                list.appendChild(fragment);
                notifyTopicListUpdated(newItems, nextPage);
            }

            var pagHtml = extractPagination(html);
            if (pagHtml) {
                pagination.innerHTML = pagHtml;
            }

            loadedPages[nextPage] = true;
            currentPage = Math.max(currentPage, nextPage);

            if (!hasNextPage(html)) {
                hasMore = false;
                showEnd();
            } else {
                if (!autoLoad) {
                    showTrigger();
                } else {
                    cleanup();
                }
            }
            isLoading = false;
            saveState();
        })
        .catch(function(err) {
            console.warn('Infinite Scroll: Failed to load page', err);
            showError();
            isLoading = false;
        });
    }

    // --- 检测列表底部距离视口底部的距离 ---
    var scrollTimeout = null;
    function onScroll() {
        if (!autoLoad) return;
        if (isLoading || !hasMore) return;

        var rect = list.getBoundingClientRect();
        var listBottom = rect.bottom;
        var viewportHeight = window.innerHeight;
        var distance = listBottom - viewportHeight; // 正数表示列表底部在视口下方

        // 只有用户滚动导致列表底部接近视口时才触发
        // 如果 distance <= 0（列表底部已进入视口）且距离 <= triggerDistance，也触发
        if (distance <= triggerDistance) {
            loadNextPage();
        }
    }

    function throttledScroll() {
        if (scrollTimeout) return;
        scrollTimeout = setTimeout(function() {
            onScroll();
            scrollTimeout = null;
        }, 200);
    }

    function init() {
        if (!hasNextPage(document.documentElement.innerHTML)) {
            hasMore = false;
            showEnd();
            return;
        }

        hidePagination();

        if (autoLoad) {
            window.addEventListener('scroll', throttledScroll);
            // 不主动触发，只依赖用户滚动
        } else {
            showTrigger();
        }
    }

    function currentHasNext() {
        var links = pagination.querySelectorAll('a');
        for (var i = 0; i < links.length; i++) {
            if (links[i].textContent.trim() === '下一页') {
                return true;
            }
        }
        var nums = pagination.querySelectorAll('a, span');
        for (var i = 0; i < nums.length; i++) {
            var num = parseInt(nums[i].textContent);
            if (num > currentPage) return true;
        }
        return false;
    }

    restoredState = restoreStoredState();
    markHistoryEntry();
    seedSeenTopicKeys();
    hidePagination();

    window.addEventListener('pagehide', saveState);
    document.addEventListener('click', function(event) {
        var link = event.target && event.target.closest ? event.target.closest('a') : null;
        if (link && list.contains(link)) saveState();
    }, true);

    if (!currentHasNext()) {
        hasMore = false;
        showEnd();
    } else if (document.readyState === 'complete') {
        init();
    } else {
        window.addEventListener('load', init);
    }

    if (restoredState) {
        notifyTopicListUpdated(Array.from(list.querySelectorAll('.post-item')), currentPage);
        restoreScrollPosition();
    }

})();
