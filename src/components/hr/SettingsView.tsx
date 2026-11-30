'use client';

import React, { useEffect, useState } from 'react';

export default function SettingsView() {
  const [trades, setTrades] = useState<any[]>([]);
  const [newTrade, setNewTrade] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [schedule, setSchedule] = useState<any>(null);
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  async function loadAll() {
    const [trRes, scRes] = await Promise.all([
      fetch('/api/hr/trades'),
      fetch('/api/hr/schedule'),
    ]);
    const [trData, scData] = await Promise.all([trRes.json(), scRes.json()]);
    setTrades(trData.trades || []);
    if (scData.schedule) {
      setSchedule(scData.schedule);
      setPeriodStart(scData.schedule.period_start || '');
      setPeriodEnd(scData.schedule.period_end || '');
      setDueDate(String(scData.schedule.due_date || '').slice(0, 10));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleAddTrade(e: React.FormEvent) {
    e.preventDefault();
    if (!newTrade.trim()) return;
    await fetch('/api/hr/trades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newTrade.trim(), description: newDesc.trim() }),
    });
    setNewTrade('');
    setNewDesc('');
    loadAll();
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    const res = await fetch('/api/hr/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        period_start: periodStart,
        period_end: periodEnd,
        due_date: dueDate ? `${dueDate}T08:00:00` : undefined,
      }),
    });
    if (res.ok) {
      setSavedMsg('Payroll bi-weekly anchor schedule updated.');
      loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">HR &amp; Payroll Settings</h1>
        <p className="text-sm text-slate-600">
          Configure bi-weekly payroll schedule anchors and labor trade classifications.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveSchedule}
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
        >
          <h2 className="font-bold text-slate-900">Bi-Weekly Payroll Schedule Anchor</h2>
          {schedule && (
            <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-600">
              Current Active Cycle: <strong>{schedule.periodStartDisplay}</strong> &ndash;{' '}
              <strong>{schedule.periodEndDisplay}</strong> (Due {schedule.dueDateDisplay})
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Period Start</label>
              <input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Period End</label>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>
          {savedMsg && <div className="text-xs text-emerald-700 font-semibold">{savedMsg}</div>}
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Save Schedule Anchor
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900">Trades / Labor Classifications</h2>
          <form onSubmit={handleAddTrade} className="flex gap-2">
            <input
              placeholder="New Trade Name (e.g. Drywall Finisher)"
              value={newTrade}
              onChange={(e) => setNewTrade(e.target.value)}
              className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
            >
              Add Trade
            </button>
          </form>
          <div className="divide-y divide-slate-100">
            {trades.map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <div className="font-semibold text-slate-900">{t.name}</div>
                  {t.description && <div className="text-xs text-slate-500">{t.description}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
