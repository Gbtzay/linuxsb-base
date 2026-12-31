# P3.1 lifecycle optimization (Extra 2.4.25)

Measured initial 2.4.19 -> 2.4.24 same-machine JSDOM five-pair reactivation 2.604 -> 3.221 ms; offline Chromium topic startup 183.7 -> 192.5 ms, no clear frame/DOM regression. Repeated same-document CPU sampling identified shell bridge work as a real synchronous hotspot, not a broad runtime slowdown. A diagnostic 100-repeat profile (not the formal benchmark) measured candidate 2.868 -> optimized 0.9945 ms p50; syncLegacyRail inclusive samples 150.3 -> 28.7 ms.

- Observe direct body shell insertion/removal plus shell subtree only; reuse validated shell section and navigation references; own and remove entry nodes and cancel pending bridge frames. Ordinary reply trees no longer enter the bridge observer.
- Parse workbench and forge styles only when the respective UI is mounted. Forge event listeners are installed only with controls. Reversible stop retains settings and permits config off/on without duplicate controls.
- Derived workbench payload rebuild is synchronous at the end of nested runtime event dispatch, once per event chain. Legacy points series is reused only for the same analytics index/version; all changed snapshots still refresh. Standalone workbench keeps its normal listeners; integrated workbench avoids duplicate render scheduling.
- No additional network polling, no source/cache changes, no change to P1/P2, native lightbox or compact preview. The independent benchmark should be rerun on the locked product; diagnosis profile is not a claim of official gains.
