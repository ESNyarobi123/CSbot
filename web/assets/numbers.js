import {
  api,
  icon,
  esc,
  btn,
  heading,
  empty,
  status,
  accountPill,
  phoneLabel,
  showModal,
  closeModal,
  notify,
  slug,
  formData,
  formError,
  lockForm,
  countUp,
} from './ui.js';
import { connectedDevice, linkPanel, linkSteps, testMessage } from './link-device.js';

const blockedStates = new Set(['logged_out', 'wrong_number', 'blocked', 'replaced']);

function phoneInput(value) {
  const number = value.replace(/[\s().-]/g, '');
  if (!/^\+?[1-9]\d{6,14}$/.test(number))
    throw new Error('Enter a number with its country code, for example +255700000000.');
  return number.startsWith('+') ? number : '+' + number;
}

function openAdd(afterSave) {
  const modal = showModal(
    'Add WhatsApp number',
    'Name the number, then link the phone. You can leave the number blank and CSbot will learn it when you scan.',
    `
    <form id="add-number-form" class="form-stack">
      <label>Number label<input name="label" required maxlength="100" placeholder="e.g. Customer Support" autocomplete="organization-title" autofocus></label>
      <label><span class="label-row">WhatsApp number <span class="optional">optional</span></span><input name="phone" type="tel" maxlength="30" placeholder="+255 700 000 000" autocomplete="tel"><small>Include the country code if you add it now. With QR linking, leaving it empty is fine.</small></label>
      <div class="pair-info">${icon('link', 18)}<span>After saving, link this number using WhatsApp on its phone.</span></div>
      <p class="form-error" role="alert"></p>
      <div class="modal-actions"><button class="btn secondary" type="button" data-cancel>Cancel</button><button class="btn primary" type="submit">${icon('plus', 16)} Add number</button></div>
    </form>`,
  );
  modal.querySelector('[data-cancel]').onclick = closeModal;
  const form = modal.querySelector('form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    lockForm(form, true);
    formError(form, '');
    try {
      const fields = formData(form);
      const phone = fields.phone.trim() ? phoneInput(fields.phone) : undefined;
      const label = fields.label.trim();
      if (!label) throw new Error('Enter a label for this number.');
      const id = (slug(label).slice(0, 36) || 'whatsapp') + '-' + crypto.randomUUID().slice(0, 7);
      const created = await api('/accounts', {
        method: 'POST',
        data: { id, label, ...(phone ? { phone } : {}) },
      });
      notify('Number added. Link its device to start replying.');
      closeModal();
      void afterSave(created);
    } catch (error) {
      formError(form, error.message);
    } finally {
      lockForm(form, false);
    }
  };
}

function manageAccount(account, refresh) {
  let current = { ...account };
  let method = account.pairing && account.phone ? 'code' : 'qr';
  let tab = 'connection';
  let previousPairing = '';
  let latestState = { status: account.status };
  let expires = 0;
  let codeExpires = 0;
  let fault = false;
  let timer;
  let clock;
  let polls;
  let adminRead;
  let groupRead;
  let groupTimer;
  const modal = showModal(
    account.label,
    account.phone ? phoneLabel(account.phone) : 'The number is learned when this phone links.',
    `
    <div class="line-tabs" aria-label="Number settings"><button class="selected" data-tab="connection" aria-pressed="true">Connection</button><button data-tab="admins" aria-pressed="false">Admin alerts</button></div>
    <div id="number-pane"></div>`,
    () => {
      clearTimeout(timer);
      clearInterval(clock);
      polls?.abort();
      adminRead?.abort();
      groupRead?.abort();
      clearTimeout(groupTimer);
    },
  );
  const pane = modal.querySelector('#number-pane');
  const route = '/accounts/' + encodeURIComponent(account.id);

  async function pairingView() {
    if (!modal.open || tab !== 'connection' || current.mode === 'mock') return;
    const latest = new AbortController();
    polls = latest;
    try {
      const result = await api(route + '/pairing', { signal: latest.signal });
      if (latest.signal.aborted || !modal.open || tab !== 'connection') return;
      const before = current.status;
      const enabledBefore = current.enabled;
      const workerBefore = latestState.workerHealthy;
      current.status = result.status;
      current.enabled = result.enabled;
      fault = false;
      latestState = result;
      expires = performance.now() + Number(result.qrRemainingMs || 0);
      codeExpires = performance.now() + Number(result.codeRemainingMs || 0);
      const fingerprint = [
        method,
        result.status,
        result.qrDataUrl,
        result.pairingCode,
        result.pairingState,
        result.gatewayHealthy,
        result.workerHealthy,
        result.enabled,
      ].join('|');
      if (fingerprint !== previousPairing) {
        previousPairing = fingerprint;
        if (
          before !== current.status ||
          enabledBefore !== current.enabled ||
          (current.status === 'connected' && workerBefore !== result.workerHealthy)
        ) {
          drawConnection();
          if (current.status === 'connected' && before !== current.status) {
            notify('WhatsApp number connected.');
            void refresh();
          }
        }
        drawLink();
      }
      updateQrClock();
    } catch (error) {
      if (!latest.signal.aborted && modal.open && tab === 'connection') {
        previousPairing = '';
        fault = true;
        if (pane.querySelector('[data-pairing]')) drawLink();
        else pane.querySelector('[data-number-error]').textContent = error.message;
      }
    } finally {
      if (!latest.signal.aborted && modal.open && tab === 'connection') timer = setTimeout(pairingView, 1500);
    }
  }
  function schedule() {
    clearTimeout(timer);
    polls?.abort();
    previousPairing = '';
    void pairingView();
  }
  function drawLink() {
    const area = pane.querySelector('[data-pairing]');
    if (!area) return;
    if (method === 'code' && !current.phone) method = 'qr';
    pane.querySelector('[data-link-steps]').innerHTML = linkSteps(current, latestState);
    area.innerHTML = linkPanel(method, latestState, fault);
    const retry = area.querySelector('[data-check-link]');
    if (retry) retry.onclick = schedule;
    const copyCode = area.querySelector('[data-copy-code]');
    if (copyCode)
      copyCode.onclick = async () => {
        try {
          await navigator.clipboard.writeText(latestState.pairingCode ?? '');
          notify('Pairing code copied.');
        } catch {
          notify('Select the code to copy it.', true);
        }
      };
    const codeButton = area.querySelector('[data-code]');
    if (codeButton)
      codeButton.onclick = async () => {
        codeButton.disabled = true;
        try {
          const result = await api(route + '/pairing-code', { method: 'POST' });
          if (!modal.open || tab !== 'connection') return;
          latestState = {
            ...latestState,
            pairingState: result.status === 'requested' ? 'requesting' : 'ready',
          };
          drawLink();
          schedule();
        } catch (error) {
          notify(error.message, true);
          codeButton.disabled = false;
        }
      };
  }
  function updateQrClock() {
    if (tab !== 'connection') return;
    const time = pane.querySelector('[data-qr-time]');
    if (time) {
      const remaining = Math.max(0, expires - performance.now());
      const interval = Math.max(1, Number(latestState.qrLifetimeMs) || 1);
      if (remaining <= 0) {
        latestState = { ...latestState, qrRemainingMs: 0 };
        drawLink();
        return;
      }
      const label = 'Refreshes in ' + Math.ceil(remaining / 1000) + 's';
      if (time.textContent !== label) time.textContent = label;
      pane.querySelector('.qr-progress i').style.width = Math.min(100, (remaining / interval) * 100) + '%';
    }
    const codeTime = pane.querySelector('[data-code-time]');
    if (codeTime) {
      const left = Math.max(0, codeExpires - performance.now());
      const label =
        left > 0
          ? `Code expires in ${Math.ceil(left / 1000)}s. Request a new one if it stops working.`
          : 'Code expired. Request a fresh code to continue.';
      if (codeTime.textContent !== label) codeTime.textContent = label;
    }
  }
  function drawConnection() {
    const connected = current.status === 'connected' || current.mode === 'mock';
    const blocked = blockedStates.has(current.status);
    pane.innerHTML = `<div class="connection-head"><span class="channel-icon">${icon('phone', 19)}</span><div><strong>Connection status</strong><small>${current.enabled ? 'This number can receive and reply when linked.' : 'Replies are paused for this number.'}</small></div>${accountPill(current)}</div>
      ${
        !current.enabled
          ? '<div class="pair-info"><span>Resume this number to reconnect its linked device.</span></div>'
          : connected
            ? current.mode === 'mock'
              ? `<div class="pair-info">${icon('check', 18)}<span>This account is in test mode.</span></div>`
              : connectedDevice(current, latestState)
            : blocked
              ? `<div class="pair-info">${icon('alert', 18)}<span>${
                  current.status === 'wrong_number'
                    ? 'The linked phone uses a different WhatsApp number. Reset the link and scan with the correct phone.'
                    : 'Reset the linked device to start a new WhatsApp connection.'
                }</span></div>`
              : `<div data-link-steps></div>${
                  current.status === 'verifying'
                    ? ''
                    : `<div class="segmented pairing-tabs" aria-label="Pairing method"><button data-method="qr" aria-pressed="${method === 'qr'}" class="${method === 'qr' ? 'selected' : ''}">${icon('qr', 15)} QR code</button>${current.phone ? `<button data-method="code" aria-pressed="${method === 'code'}" class="${method === 'code' ? 'selected' : ''}">${icon('key', 15)} Pairing code</button>` : ''}</div>`
                }
                <div data-pairing></div>`
      }
      <div class="modal-actions spread">${current.mode === 'baileys' ? `<button type="button" class="text-button danger" data-reset>Reset device link</button>` : '<span></span>'}
        ${btn(current.enabled ? 'Pause replies' : 'Resume replies', current.enabled ? 'pause' : 'play', 'data-toggle')}</div>
      <p class="form-error" data-number-error role="alert"></p>`;
    pane.querySelectorAll('[data-method]').forEach(
      (button) =>
        (button.onclick = () => {
          method = button.dataset.method;
          drawConnection();
          schedule();
        }),
    );
    drawLink();
    const copy = pane.querySelector('[data-copy-test]');
    if (copy)
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(testMessage);
          notify('Test message copied.');
        } catch {
          notify('Select the test message to copy it.', true);
        }
      };
    pane.querySelector('[data-toggle]').onclick = async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        current = {
          ...current,
          ...(await api(route, { method: 'PATCH', data: { enabled: !current.enabled } })),
        };
        notify(current.enabled ? 'Replies resumed.' : 'Replies paused.');
        latestState = { status: current.status };
        expires = 0;
        drawConnection();
        schedule();
        void refresh();
      } catch (error) {
        pane.querySelector('[data-number-error]').textContent = error.message;
        button.disabled = false;
      }
    };
    const reset = pane.querySelector('[data-reset]');
    if (reset)
      reset.onclick = () => {
        const actions = reset.closest('.modal-actions');
        actions.innerHTML = `<div class="reset-confirm"><strong>Reset this device link?</strong><small>You will need to link the phone again.</small></div>
        <div class="button-group">${btn('Cancel', '', 'data-keep')}${btn('Reset link', 'refresh', 'data-confirm', 'danger-button')}</div>`;
        actions.querySelector('[data-keep]').onclick = drawConnection;
        actions.querySelector('[data-confirm]').onclick = async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          try {
            await api(route + '/reset-session', { method: 'POST' });
            current.status = 'offline';
            latestState = { status: 'offline' };
            method = 'qr';
            notify('Device link reset.');
            drawConnection();
            schedule();
            void refresh();
          } catch (error) {
            pane.querySelector('[data-number-error]').textContent = error.message;
            button.disabled = false;
          }
        };
      };
  }
  async function drawAdmins() {
    const settings = pane.querySelector('[data-admin-numbers]');
    adminRead?.abort();
    const controller = new AbortController();
    adminRead = controller;
    settings.innerHTML =
      '<div class="inline-loading"><div class="spinner"></div><span>Loading alert numbers…</span></div>';
    try {
      const { numbers } = await api(route + '/admin-numbers', { signal: controller.signal });
      if (controller.signal.aborted || !modal.open || tab !== 'admins') return;
      settings.innerHTML = `<form class="form-stack"><label>WhatsApp numbers<textarea name="numbers" rows="4" placeholder="+255 700 000 000">${esc(numbers.map(phoneLabel).join('\n'))}</textarea><small>One number per line, up to 20. These admins receive support, sales and payment alerts for this account.</small></label>
        <p class="form-error" role="alert"></p><div class="modal-actions"><button type="submit" class="btn primary">Save alert numbers</button></div></form>`;
      const form = settings.querySelector('form');
      form.onsubmit = async (event) => {
        event.preventDefault();
        lockForm(form, true);
        formError(form, '');
        try {
          const list = formData(form)
            .numbers.split(/\n+/)
            .map((value) => value.trim())
            .filter(Boolean)
            .map(phoneInput);
          await api(route + '/admin-numbers', { method: 'PUT', data: { numbers: list } });
          notify('Admin alert numbers saved.');
        } catch (error) {
          formError(form, error.message);
        } finally {
          lockForm(form, false);
        }
      };
    } catch (error) {
      if (!controller.signal.aborted && modal.open && tab === 'admins') {
        settings.innerHTML = empty('Alert numbers unavailable', error.message, 'alert', btn('Retry', 'refresh', 'data-retry-admins', 'small'));
        settings.querySelector('[data-retry-admins]').onclick = drawAdmins;
      }
    }
  }
  async function drawGroup(previousCheck, draft) {
    const settings = pane.querySelector('[data-alert-groups]');
    groupRead?.abort();
    clearTimeout(groupTimer);
    const controller = new AbortController();
    groupRead = controller;
    const path = route + '/alert-group';
    settings.innerHTML = '<div class="inline-loading" role="status"><div class="spinner"></div><span>Loading WhatsApp groups…</span></div>';
    try {
      const state = await api(path, { signal: controller.signal });
      if (controller.signal.aborted || !modal.open || tab !== 'admins') return;
      if (state.refreshing) {
        groupTimer = setTimeout(() => void drawGroup(previousCheck, draft), 1500);
        return;
      }
      const linked = state.mode === 'baileys' && state.enabled && state.status === 'connected';
      const groups = [...state.groups].sort((a, b) => a.name.localeCompare(b.name));
      const saved = new Set(state.selectedGroups ?? (state.selected ? [state.selected] : []));
      const available = new Set(groups.map(group => group.jid));
      const savedHelp = state.helpGroups ?? {};
      const help = draft?.helpGroups ?? savedHelp;
      const checked = new Set([...(draft?.alerts ?? saved)].filter(jid => saved.has(jid) || linked && available.has(jid)));
      const options = [...groups, ...[...new Set([...saved, ...Object.keys(savedHelp)])].filter(jid => !available.has(jid)).map(jid => ({ jid, name: 'Saved group · unavailable' }))];
      settings.innerHTML = `<form class="form-stack">
        <small>Choose up to 10 private staff groups. Support alerts may include customer details or screenshots.</small>
        <fieldset class="alert-group-options"><legend>Support alert groups <span data-group-count></span></legend>
          ${options.length ? options.map(group => `<label class="alert-group-option">
            <input type="checkbox" name="group" value="${esc(group.jid)}" ${checked.has(group.jid) ? 'checked' : ''} ${!linked && !saved.has(group.jid) ? 'disabled' : ''}>
            <span>${esc(group.name)} <small>· ${esc(group.jid.replace('@g.us', '').slice(-6))}</small></span>
          </label>`).join('') : '<small>No groups to select.</small>'}
        </fieldset>
        <fieldset class="alert-group-options">
          <legend>Customer help groups <span data-help-count></span></legend>
          <small>CSbot answers supported questions in the group using the selected system. Use separate groups for private support alerts.</small>
          ${options.length ? options.map(group => `<label class="alert-group-option">
            <span>${esc(group.name)} <small>· ${esc(group.jid.replace('@g.us', '').slice(-6))}</small></span>
            <select name="helpGroup" data-jid="${esc(group.jid)}" ${(!linked || !available.has(group.jid)) && !savedHelp[group.jid] ? 'disabled' : ''}>
              <option value="">Off</option>
              <option value="wotefy" ${help[group.jid] === 'wotefy' ? 'selected' : ''}>WoteFy</option>
              <option value="lubfy" ${help[group.jid] === 'lubfy' ? 'selected' : ''}>LubFy</option>
            </select>
          </label>`).join('') : '<small>No groups to select.</small>'}
          <small data-group-overlap hidden>Choose either private alerts or customer help for each group.</small>
        </fieldset>
        <div class="pair-info">${icon('alert', 17)}<span>${!linked
          ? 'Connect this WhatsApp number to look up its groups.'
          : !state.checkedAt ? 'Add the linked phone to the group, then refresh groups.'
          : !groups.length ? 'No eligible groups found. Add the linked phone to a regular group that allows member messages.'
          : 'Admins listed here can use Reply on a group alert to update the customer.'}</span></div>
        <p class="form-error" role="alert">${previousCheck !== undefined && previousCheck === state.checkedAt ? 'Could not refresh groups. Try again.' : ''}</p>
        <div class="modal-actions spread">${btn('Refresh groups', 'refresh', 'data-refresh-groups' + (linked ? '' : ' disabled'))}<button class="btn primary" type="submit" disabled>Save groups</button></div>
      </form>`;
      const form = settings.querySelector('form');
      const selectedValues = () => [...form.querySelectorAll('[name=group]:checked')].map(option => option.value);
      const helpValues = () => Object.fromEntries([...form.querySelectorAll('[name=helpGroup]')]
        .filter(option => option.value).map(option => [option.dataset.jid, option.value]));
      const submit = form.querySelector('[type=submit]');
      const updateSelection = () => {
        const values = selectedValues();
        const entries = Object.entries(helpValues());
        const overlap = entries.some(([jid]) => values.includes(jid));
        form.querySelector('[data-group-overlap]').hidden = !overlap;
        form.querySelector('[data-help-count]').textContent = entries.length + ' / 10 selected';
        const sameHelp = entries.length === Object.keys(savedHelp).length && entries.every(([jid, mode]) => savedHelp[jid] === mode);
        form.querySelector('[data-group-count]').textContent = values.length + ' / 10 selected';
        submit.disabled = overlap || values.length > 10 || entries.length > 10 ||
          (sameHelp && values.length === saved.size && values.every(jid => saved.has(jid)));
      };
      form.onchange = updateSelection;
      updateSelection();
      form.querySelector('[data-refresh-groups]').onclick = async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        submit.disabled = true;
        try {
          await api(path + '/refresh', { method: 'POST', signal: controller.signal });
          if (!controller.signal.aborted) void drawGroup(state.checkedAt, { alerts: selectedValues(), helpGroups: helpValues() });
        } catch (error) {
          if (!controller.signal.aborted) {
            formError(form, error.message);
            button.disabled = false;
            updateSelection();
          }
        }
      };
      form.onsubmit = async (event) => {
        event.preventDefault();
        lockForm(form, true);
        try {
          await api(path, { method: 'PUT', data: { jids: selectedValues(), helpGroups: helpValues() } });
          if (controller.signal.aborted) return;
          notify('WhatsApp group settings saved.');
          void drawGroup();
        } catch (error) {
          if (!controller.signal.aborted) {
            formError(form, error.message);
            updateSelection();
          }
        }
      };
    } catch (error) {
      if (!controller.signal.aborted && modal.open && tab === 'admins') {
        settings.innerHTML = empty('Groups unavailable', error.message, 'alert', btn('Retry', 'refresh', 'data-retry-group', 'small'));
        settings.querySelector('[data-retry-group]').onclick = () => void drawGroup();
      }
    }
  }
  modal.querySelectorAll('[data-tab]').forEach(
    (button) =>
      (button.onclick = () => {
        tab = button.dataset.tab;
        modal
          .querySelectorAll('[data-tab]')
          .forEach((item) => {
            item.classList.toggle('selected', item === button);
            item.setAttribute('aria-pressed', String(item === button));
          });
        clearTimeout(timer);
        polls?.abort();
        adminRead?.abort();
        groupRead?.abort();
        clearTimeout(groupTimer);
        if (tab === 'admins') {
          pane.innerHTML = `<div class="alert-settings">
            <section><h3>Admin numbers</h3><div data-admin-numbers></div></section>
            <section><h3>WhatsApp groups</h3><div data-alert-groups></div></section>
          </div>`;
          void drawAdmins();
          void drawGroup();
        } else {
          drawConnection();
          schedule();
        }
      }),
  );
  clock = setInterval(updateQrClock, 250);
  drawConnection();
  schedule();
}

export async function numbers(container, signal, route) {
  let accounts = await api('/accounts', { signal });
  if (signal.aborted) return;
  let filter = 'all';
  let query = '';
  let refreshing;
  let lastChecked = new Date();
  const updating = new Set();
  container.innerHTML = `${heading('WhatsApp numbers', 'Add and manage the WhatsApp numbers that reply to your customers.', btn('Refresh', 'refresh', 'data-refresh') + btn('Add number', 'plus', 'data-add', 'primary'))}
    <div class="number-summary" id="number-summary"></div>
    <section class="card numbers-card">
      <header class="card-head"><div class="card-title"><span class="card-icon">${icon('phone', 18)}</span><div><h2>Business numbers</h2><p>Manage linked devices and reply status</p></div></div>
        <label class="field-search">${icon('search', 17)}<input type="search" placeholder="Search numbers" aria-label="Search numbers"></label></header>
      <div class="numbers-filters line-tabs" id="number-filters"></div>
      <div class="numbers-sync" data-number-sync></div>
      <div id="numbers-results"></div>
    </section>`;
  const sync = container.querySelector('[data-number-sync]');
  const syncTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Dar_es_Salaam', timeStyle: 'medium' });
  function showSync(stale = false) {
    sync.classList.toggle('is-stale', stale);
    sync.textContent = (stale ? 'Could not refresh. Last checked ' : 'Last checked ') + syncTime.format(lastChecked) + ' EAT';
  }

  function show() {
    const summary = [
      ['Total numbers', accounts.length, 'phone', 'violet'],
      [
        'Connected',
        accounts.filter((account) => status(account).group === 'connected').length,
        'link',
        'green',
      ],
      [
        'Awaiting connection',
        accounts.filter((account) => status(account).group === 'pending').length,
        'qr',
        'amber',
      ],
    ]
      .map(
        ([label, amount, symbol, color]) =>
          `<div class="card summary-tile"><span class="metric-icon ${color}">${icon(symbol, 20)}</span><span>${label}<strong data-count="${Number(amount) || 0}">${amount}</strong></span></div>`,
      )
      .join('');
    const tiles = container.querySelector('#number-summary');
    if (tiles.dataset.snapshot !== summary) {
      const first = !tiles.dataset.snapshot;
      tiles.innerHTML = summary;
      tiles.dataset.snapshot = summary;
      if (first) countUp(tiles);
    }
    const tabs = [
      ['all', 'All numbers'],
      ['connected', 'Connected'],
      ['pending', 'Awaiting connection'],
      ['paused', 'Paused'],
    ];
    const filters = container.querySelector('#number-filters');
    if (!filters.childElementCount) {
      filters.innerHTML = tabs
        .map(([value, label]) => `<button data-filter="${value}">${label} <b></b></button>`)
        .join('');
      filters.querySelectorAll('button').forEach(
        (button) =>
          (button.onclick = () => {
            filter = button.dataset.filter;
            show();
          }),
      );
    }
    filters.querySelectorAll('button').forEach((button) => {
      const selected = filter === button.dataset.filter;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('b').textContent =
        button.dataset.filter === 'all'
          ? accounts.length
          : accounts.filter((account) => status(account).group === button.dataset.filter).length;
    });
    const visible = accounts.filter(
      (account) =>
        (filter === 'all' || status(account).group === filter) &&
        (account.label.toLowerCase().includes(query) ||
          (account.phone || '').includes(query.replace(/^\+/, '')) ||
          account.id.includes(query)),
    );
    const results = container.querySelector('#numbers-results');
    results.innerHTML = visible.length
      ? `<div class="table-wrap"><table class="number-table"><thead><tr>
      <th>Account name</th><th>Phone number</th><th>Connection</th><th>Replies</th><th><span class="sr-only">Actions</span></th>
      </tr></thead><tbody>${visible
        .map(
          (account) => `<tr>
        <td><div class="table-person"><span class="channel-icon">${icon('inbox', 19)}</span><div><b>${esc(account.label)}</b><small>${account.mode === 'mock' ? 'Test account' : 'WhatsApp'}</small></div></div></td>
        <td class="phone-cell">${account.phone ? phoneLabel(account.phone) : '<span class="muted-inline">Set after linking</span>'}</td>
        <td>${accountPill(account)}</td>
        <td><button type="button" class="switch ${account.enabled ? 'on' : ''}" role="switch" aria-checked="${account.enabled}" aria-label="Replies for ${esc(account.label)}" data-switch="${esc(account.id)}" ${updating.has(account.id) ? 'disabled' : ''}><span></span></button> <span class="switch-label">${account.enabled ? 'Enabled' : 'Paused'}</span></td>
        <td><div class="table-actions"><a class="icon-btn" title="View chats" aria-label="View chats for ${esc(account.label)}" href="#inbox/account/${esc(account.id)}">${icon('inbox', 16)}</a>
          ${btn(account.enabled && status(account).group === 'pending' ? 'Connect' : 'Manage', '', `data-manage="${esc(account.id)}"`, 'small')}</div></td>
      </tr>`,
        )
        .join('')}</tbody></table></div>`
      : accounts.length
        ? empty('No matching numbers', 'Try another search or connection status.', 'search')
        : empty(
            'Add your first WhatsApp number',
            'Link a number to bring customer messages into CSbot.',
            'phone',
            btn('Add number', 'plus', 'data-empty-add', 'primary'),
          );
    results.querySelector('[data-empty-add]')?.addEventListener('click', add);
    results.querySelectorAll('[data-manage]').forEach(
      (button) =>
        (button.onclick = () =>
          manageAccount(
            accounts.find((account) => account.id === button.dataset.manage),
            refresh,
          )),
    );
    results.querySelectorAll('[data-switch]').forEach(
      (button) =>
        (button.onclick = async () => {
          const account = accounts.find((item) => item.id === button.dataset.switch);
          if (updating.has(account.id)) return;
          updating.add(account.id);
          button.disabled = true;
          try {
            const saved = await api('/accounts/' + account.id, { method: 'PATCH', data: { enabled: !account.enabled } });
            await refreshing;
            accounts = accounts.map((item) => item.id === account.id ? { ...item, ...saved } : item);
            notify(account.enabled ? 'Replies paused.' : 'Replies resumed.');
          } catch (error) {
            notify(error.message, true);
          } finally {
            updating.delete(account.id);
            if (!signal.aborted) { show(); void refresh(); }
          }
        }),
    );
  }
  function refresh() {
    if (refreshing) return refreshing;
    refreshing = fetchAccounts().finally(() => { refreshing = undefined; });
    return refreshing;
  }
  async function fetchAccounts() {
    try {
      const next = await api('/accounts', { signal });
      if (signal.aborted) return;
      lastChecked = new Date();
      showSync();
      if (JSON.stringify(next) !== JSON.stringify(accounts)) {
        accounts = next;
        show();
      }
    } catch (error) {
      if (!signal.aborted) showSync(true);
    }
  }
  const add = () =>
    openAdd(async (account) => {
      await refresh();
      if (!signal.aborted) manageAccount(account, refresh);
    });
  container.querySelector('[data-add]').onclick = add;
  const refreshButton = container.querySelector('[data-refresh]');
  refreshButton.onclick = async () => {
    refreshButton.disabled = true;
    try { await refresh(); }
    finally { refreshButton.disabled = false; }
  };
  container.querySelector('.field-search input').oninput = (event) => {
    query = event.target.value.trim().toLowerCase();
    show();
  };
  show();
  showSync();
  if (route === 'new') {
    history.replaceState(null, '', '#numbers');
    add();
  } else if (route) {
    const account = accounts.find((item) => item.id === route);
    if (account) manageAccount(account, refresh);
  }
  const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
}
