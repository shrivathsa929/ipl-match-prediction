import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import { FileText, Search, Shield, RefreshCw } from 'lucide-react';

export const AdminAuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchAuditLogs = async () => {
    try {
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false });

      if (data) setLogs(data);
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditLogs();
  }, []);

  const filteredLogs = logs.filter((l) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.target_type?.toLowerCase().includes(q) ||
      JSON.stringify(l.details || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400 mb-2">
            <Shield className="w-3.5 h-3.5" />
            <span>Integrity & Compliance</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-display">
            ADMINISTRATOR AUDIT LOGS
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Complete immutable log of administrative events, balance adjustments, settings updates, and match settlements
          </p>
        </div>

        <button
          onClick={fetchAuditLogs}
          className="self-start sm:self-center px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-2 hover:border-slate-700 transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Logs</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative w-full sm:w-80">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by action or target..."
          className="w-full bg-slate-900/90 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
        />
      </div>

      {/* Logs Table */}
      <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm">Loading audit logs...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No audit logs found.</div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredLogs.map((log) => (
              <div key={log.id} className="p-4 sm:p-5 hover:bg-slate-800/30 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded bg-slate-800 text-amber-400 font-mono text-xs font-bold">
                      {log.action}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      Target: <strong className="text-white">{log.target_type}</strong> ({log.target_id || 'system'})
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatToISTDate(log.created_at)} at {formatToISTTime(log.created_at)}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-300 font-mono overflow-x-auto">
                  {typeof log.details === 'object'
                    ? JSON.stringify(log.details, null, 2)
                    : log.details}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
