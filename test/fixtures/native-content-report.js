/* content_report */
(function () {
    document.addEventListener('submit', function (event) {
        var form = event.target;
        if (!(form instanceof HTMLFormElement) || !form.matches('[data-content-report-submit]')) return;
        if (form.dataset.contentReportConfirmed === '1') {
            delete form.dataset.contentReportConfirmed;
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (form.dataset.contentReportConfirming === '1') return;
        if (typeof openConfirm !== 'function') return;
        form.dataset.contentReportConfirming = '1';
        var submitter = event.submitter;
        var message = '本次举报需要支付' + form.dataset.contentReportDeposit + '积分作为押金，举报不通过将不退回！是否确认？';
        var pending = openConfirm(message, '确认举报');
        var box = document.querySelector('.confirm-box');
        if (box) {
            box.classList.add('content-report-confirm');
            var buttons = box.querySelectorAll('.confirm-actions button');
            if (buttons.length === 2) {
                buttons[0].textContent = '算了，我再想想！';
                buttons[1].textContent = '确认，坚决举报！';
            }
        }
        pending.then(function (confirmed) {
            delete form.dataset.contentReportConfirming;
            if (!confirmed || !form.isConnected) return;
            form.dataset.contentReportConfirmed = '1';
            form.requestSubmit(submitter || undefined);
            delete form.dataset.contentReportConfirmed;
        });
    }, true);
})();
