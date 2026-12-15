import { useEffect, useMemo, useState } from 'react';
import { FiImage, FiSave, FiSend, FiTrash2, FiUpload } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useSettingsStore } from '../../../../shared/store/settingsStore';
import { useStoreSettings } from '../../../../storefront/lib/storeSettings';
import * as adminService from '../../services/adminService';
import { SETTINGS_TABS } from './settingsSchema';
import ShippingCampaigns from './ShippingCampaigns';

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const setPath = (obj, path, value) => {
  const keys = path.split('.');
  const out = { ...obj };
  let cur = out;
  keys.slice(0, -1).forEach((k) => {
    cur[k] = { ...(cur[k] || {}) };
    cur = cur[k];
  });
  cur[keys[keys.length - 1]] = value;
  return out;
};

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

const MAX_HERO_IMAGE_MB = 5;

const HeroImageField = ({ field, value, onChange }) => {
  const [busy, setBusy] = useState(false);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type?.startsWith('image/')) return toast.error('Choose an image file (JPG, PNG, WebP).');
    if (file.size > MAX_HERO_IMAGE_MB * 1024 * 1024) return toast.error(`Image must be under ${MAX_HERO_IMAGE_MB} MB.`);
    setBusy(true);
    try {
      const res = await adminService.uploadHeroImage(file);
      const nextUrl = res?.data?.heroImage || '';
      if (nextUrl) onChange(nextUrl);
      if (res?.data?.settings) {
        useSettingsStore.getState().setSettings(res.data.settings);
      }
      useStoreSettings.getState().load(true);
      toast.success(
        res?.data?.deletedPrevious
          ? 'Hero background updated and previous image deleted'
          : 'Hero background image uploaded',
      );
    } catch {
      // api.js surfaces the server error toast
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!value) return;
    setBusy(true);
    try {
      const res = await adminService.deleteHeroImage();
      onChange('');
      if (res?.data?.settings) {
        useSettingsStore.getState().setSettings(res.data.settings);
      }
      useStoreSettings.getState().load(true);
      toast.success('Custom hero image deleted; reverted to default studio background');
    } catch {
      // api.js surfaces error toast
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <span className="block text-sm font-medium text-gray-800">{field.label}</span>
          {field.help && <span className="block text-xs text-gray-500 mt-0.5">{field.help}</span>}
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white border border-gray-200 text-gray-600">
          {value ? 'Custom uploaded image active' : 'Default studio image'}
        </span>
      </div>

      <div className="relative aspect-[16/7] max-h-56 w-full rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center">
        {value ? (
          <img src={value} alt="Hero background preview" className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1 text-gray-400 text-xs">
            <FiImage className="text-2xl" />
            <span>Using default studio photograph</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <label
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-primary-600 text-white text-xs font-semibold transition-colors ${
            busy ? 'opacity-60 cursor-wait' : 'cursor-pointer hover:bg-primary-700'
          }`}
        >
          <FiUpload />
          <span>{busy ? 'Uploading…' : value ? 'Replace background image' : 'Upload background image'}</span>
          <input type="file" accept="image/*" onChange={handleUpload} disabled={busy} className="hidden" />
        </label>

        {value && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            <FiTrash2 />
            <span>Delete &amp; reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

const Field = ({ field, value, onChange, settings }) => {
  const id = `set-${field.path}`;
  if (field.type === 'hero-image') return <HeroImageField field={field} value={value} onChange={onChange} />;
  if (field.type === 'campaigns') return <ShippingCampaigns value={Array.isArray(value) ? value : []} onChange={onChange} />;
  if (field.type === 'toggle') {
    return (
      <label htmlFor={id} className="flex items-start justify-between gap-4 p-3 border border-gray-200 rounded-lg cursor-pointer">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-800">{field.label}</span>
          {field.help && <span className="block text-xs text-gray-500 mt-0.5">{field.help}</span>}
        </span>
        <span className="relative inline-flex items-center flex-shrink-0 mt-0.5">
          <input id={id} type="checkbox" className="sr-only peer" checked={value !== false} onChange={(e) => onChange(e.target.checked)} />
          <span className="w-11 h-6 bg-gray-200 rounded-full peer-checked:bg-primary-600 transition-colors" />
          <span className="absolute left-0.5 top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform peer-checked:translate-x-5" />
        </span>
      </label>
    );
  }
  const common = { id, className: inputCls, placeholder: field.placeholder };
  let control;
  if (field.type === 'textarea') {
    control = <textarea {...common} rows={3} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === 'select') {
    control = (
      <select {...common} value={value ?? field.options[0][0]} onChange={(e) => onChange(e.target.value)}>
        {field.options.map(([v, label]) => (
          <option key={v} value={v}>{label}</option>
        ))}
      </select>
    );
  } else if (field.type === 'number') {
    control = (
      <input
        {...common}
        type="number"
        min={field.min}
        max={field.max}
        step={field.step ?? 'any'}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      />
    );
  } else if (field.type === 'password') {
    const saved = getPath(settings, 'email.smtpPasswordSet');
    control = (
      <input {...common} type="password" autoComplete="new-password" placeholder={saved ? '•••••••• (saved)' : ''} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
    );
  } else {
    control = <input {...common} type={field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text'} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1.5">{field.label}</label>
      {control}
      {field.help && <p className="text-xs text-gray-500 mt-1">{field.help}</p>}
    </div>
  );
};

/** One Settings tab, rendered from settingsSchema.js. Saves only the fields on this tab. */
const SettingsForm = ({ tab }) => {
  const groups = SETTINGS_TABS[tab] || [];
  const { settings, initialize, hasLoaded } = useSettingsStore();
  const [draft, setDraft] = useState(() => (hasLoaded ? settings : null));
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (hasLoaded) setDraft(settings);
  }, [settings, hasLoaded]);

  const paths = useMemo(() => groups.flatMap((g) => g.fields.map((f) => f.path)), [groups]);

  if (!draft) return <p className="text-sm text-gray-500">Loading settings…</p>;

  const save = async (e) => {
    e.preventDefault();
    let patch = {};
    for (const p of paths) {
      const v = getPath(draft, p);
      if (v === '' && groups.some((g) => g.fields.some((f) => f.path === p && f.type === 'number'))) {
        return toast.error('Fill in every number (use 0 where it says so).');
      }
      if (v !== undefined) patch = setPath(patch, p, v);
    }
    setSaving(true);
    try {
      await adminService.updateSettings(patch);
      await initialize();
      toast.success('Settings saved');
    } catch {
      // api.js shows the server message
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await adminService.sendTestEmail(testTo.trim() || undefined);
      toast.success(res?.message || 'Test email sent');
    } catch {
      // api.js shows the server message
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-8">
      {groups.map((group) => (
        <section key={group.title}>
          <h3 className="text-base font-semibold text-gray-800">{group.title}</h3>
          {group.note && <p className="text-xs text-gray-500 mt-0.5">{group.note}</p>}
          <div className={`mt-3 grid gap-3 ${group.fields.every((f) => f.type === 'toggle') ? '' : 'sm:grid-cols-2'}`}>
            {group.fields.map((field) => (
              <div key={field.path} className={field.type === 'textarea' || field.type === 'campaigns' || field.type === 'hero-image' ? 'sm:col-span-2' : ''}>
                <Field field={field} value={getPath(draft, field.path)} settings={settings} onChange={(v) => setDraft((d) => setPath(d, field.path, v))} />
              </div>
            ))}
          </div>
          {group.testEmail && (
            <div className="mt-3 flex flex-col sm:flex-row gap-2">
              <input className={inputCls} type="email" placeholder="Send a test to… (default: your admin email)" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
              <button type="button" onClick={sendTest} disabled={testing} className="flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-60 whitespace-nowrap">
                <FiSend /> {testing ? 'Sending…' : 'Save first, then send test'}
              </button>
            </div>
          )}
        </section>
      ))}
      <div className="flex justify-end pt-4 border-t border-gray-200">
        <button type="submit" disabled={saving} className="flex items-center gap-2 px-6 py-2 gradient-green text-white rounded-lg font-semibold text-sm disabled:opacity-60 w-full sm:w-auto justify-center">
          <FiSave /> {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  );
};

export default SettingsForm;
