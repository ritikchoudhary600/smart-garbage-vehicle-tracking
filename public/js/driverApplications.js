// Driver applications are stored against the signed-in profile.
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const dialog = el('driver-application');
  const form = el('driver-form');
  const status = el('driver-status');
  const list = el('driver-review-list');
  const applications = () => window.Auth.client.from('driver_applications');
  const button = form.querySelector('button[type=submit]');

  async function readStatus() {
    form.hidden = true;
    status.textContent = 'Checking application…';
    const { data, error } = await applications().select('status')
      .eq('applicant_id', window.Auth.profile.id).maybeSingle();
    if (error) {
      status.textContent = 'Could not check your application. Close and reopen to retry.';
      return;
    }
    const messages = {
      pending: 'Pending review by the municipal admin.',
      rejected: 'Your driver application was rejected.',
      approved: 'Your driver application was approved. Reload to open the Driver view.'
    };
    status.textContent = data ? messages[data.status] : '';
    form.hidden = Boolean(data);
  }

  function openApplication() {
    const { fullName, email, phone } = window.Auth.profile;
    el('driver-identity').textContent = [fullName, email].filter(Boolean).join(' · ');
    if (!form.elements.phone.value) form.elements.phone.value = phone || '';
    dialog.showModal();
    readStatus();
  }
  el('apply-driver-pending').onclick = openApplication;
  el('apply-driver-resident').onclick = openApplication;
  el('driver-close').onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      for (const field of Object.keys(values)) values[field] = values[field].trim();
      if (Object.values(values).some(value => !value)) {
        status.textContent = 'Please fill in each field.';
        return;
      }
      const { error } = await applications().insert({ ...values, applicant_id: window.Auth.profile.id });
      if (error && error.code !== '23505') throw error;
      await readStatus();
    } catch {
      status.textContent = 'Could not submit your application. Please try again.';
    } finally {
      button.disabled = false;
    }
  };

  function renderRequest(row) {
    const item = document.createElement('article');
    const name = document.createElement('strong');
    name.textContent = [row.profiles?.full_name, row.profiles?.email].filter(Boolean).join(' · ');
    const details = document.createElement('p');
    details.textContent = 'Contact: ' + row.phone + ' · Preferred ward: ' + row.ward
      + ' · Driving licence type: ' + row.licence_type + ' · Driving experience: ' + row.experience;
    const message = document.createElement('p');
    item.append(name, details);
    for (const decision of ['Approve', 'Reject']) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'btn btn-outline btn-xs';
      action.textContent = decision;
      action.onclick = async () => {
        const buttons = item.querySelectorAll('button');
        buttons.forEach(b => { b.disabled = true; });
        const { error } = await window.Auth.client.rpc('review_driver_application', {
          p_applicant: row.applicant_id, p_approve: decision === 'Approve'
        });
        if (error) {
          message.textContent = error.message;
          buttons.forEach(b => { b.disabled = false; });
          return;
        }
        await refresh();
      };
      item.append(action);
    }
    item.append(message);
    return item;
  }

  let request = 0;
  async function refresh() {
    const current = ++request;
    const { data, error } = await applications()
      .select('applicant_id,phone,ward,licence_type,experience,profiles(full_name,email)')
      .eq('status', 'pending').order('submitted_at');
    if (current !== request) return;
    el('driver-review-count').textContent = error ? '' : '(' + data.length + ')';
    if (error || !data.length) {
      list.textContent = error ? 'Could not load applications. Use Refresh to try again.' : 'No pending applications.';
    } else {
      list.replaceChildren(...data.map(renderRequest));
    }
  }
  el('driver-refresh').onclick = refresh;
  window.DriverApplications = {
    openReview() {
      el('driver-reviews').hidden = false;
      refresh();
      document.querySelector('.role-tab[data-role="control"]').addEventListener('click', refresh);
      document.querySelector('.subtab[data-pane="people"]').addEventListener('click', refresh);
    }
  };
})();
