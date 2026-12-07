'use client';

import React, { useState } from 'react';
import { AppUser, ALL_TOOLS, AppToolId, UserRole } from '@/lib/hr/auth';

interface UserManagementModalProps {
  currentUser: AppUser;
  allUsers: AppUser[];
  onSaveUsers: (updatedUsers: AppUser[]) => void;
  onClose: () => void;
}

export default function UserManagementModal({
  currentUser,
  allUsers,
  onSaveUsers,
  onClose,
}: UserManagementModalProps) {
  const [users, setUsers] = useState<AppUser[]>(allUsers);
  const [selectedUserId, setSelectedUserId] = useState<string>(
    allUsers.find((u) => u.id !== 'caroline')?.id || 'jacki'
  );
  const [hasSaved, setHasSaved] = useState(false);

  // Security Gate: Caroline only
  if (!currentUser.canManageUsers && currentUser.id !== 'caroline') {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-rose-600 rounded-2xl p-6 text-center max-w-md text-white">
          <div className="text-3xl mb-2">ðŸš«</div>
          <h3 className="text-lg font-bold text-rose-400">Access Denied</h3>
          <p className="text-xs text-slate-300 mt-2">
            Only Administrator (Caroline) has permission to manage users, edit roles, and assign tool permissions.
          </p>
          <button
            onClick={onClose}
            className="mt-5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const selectedUser = users.find((u) => u.id === selectedUserId) || users[0];

  const handleUpdateUser = (field: keyof AppUser, value: any) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === selectedUserId) {
          return { ...u, [field]: value };
        }
        return u;
      })
    );
    setHasSaved(false);
  };

  const handleToggleTool = (toolId: AppToolId) => {
    // Caroline always maintains full access to all tools
    if (selectedUser.id === 'caroline') return;

    const currentTools = selectedUser.allowedTools || [];
    const updated = currentTools.includes(toolId)
      ? currentTools.filter((t) => t !== toolId)
      : [...currentTools, toolId];

    handleUpdateUser('allowedTools', updated);
  };

  const handleSaveAll = () => {
    onSaveUsers(users);
    setHasSaved(true);
    setTimeout(() => setHasSaved(false), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full flex flex-col shadow-2xl overflow-hidden my-auto max-h-[92vh]">
        {/* Header */}
        <div className="p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-900/60 border border-purple-500/40 text-purple-300 flex items-center justify-center text-xl shrink-0">
              ðŸ‘‘
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-400">
                  Administrator Control Panel
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-950 border border-purple-800 text-purple-300 font-mono">
                  Caroline Only
                </span>
              </div>
              <h2 className="text-base font-bold text-white mt-0.5">
                User Access &amp; Tool Permission Management
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold flex items-center justify-center transition"
          >
            &times;
          </button>
        </div>

        {/* Content Layout: User List on Left, Permissions & Profile on Right */}
        <div className="flex-1 flex flex-col sm:flex-row overflow-hidden min-h-[460px]">
          {/* User selector sidebar */}
          <div className="w-full sm:w-64 bg-slate-950/70 border-r border-slate-800/80 p-4 space-y-2 overflow-y-auto shrink-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Select User to Edit
            </div>
            {users.map((u) => {
              const isSelected = u.id === selectedUserId;
              return (
                <button
                  key={u.id}
                  onClick={() => setSelectedUserId(u.id)}
                  className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${
                    isSelected
                      ? 'bg-purple-950/60 border-purple-500 text-white shadow-md'
                      : 'bg-slate-900/50 hover:bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 border ${u.avatarColor}`}
                  >
                    {u.avatarIcon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold truncate">{u.name}</span>
                      {u.id === 'caroline' && (
                        <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-purple-900 text-purple-200">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {u.allowedTools?.length || 0} Tools Enabled
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* User Details & Permissions Editor */}
          <div className="flex-1 p-6 overflow-y-auto space-y-5 bg-slate-900">
            {/* User Profile Header & Role */}
            <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 border shadow-inner ${selectedUser.avatarColor}`}
                >
                  {selectedUser.avatarIcon}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{selectedUser.name}</span>
                    {selectedUser.id === 'caroline' && (
                      <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-purple-900 text-purple-200 border border-purple-700">
                        Primary Administrator
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{selectedUser.description}</p>
                </div>
              </div>
            </div>

            {/* Editable Fields: Display Name & Role Title */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Full Name / Display Name
                </label>
                <input
                  type="text"
                  value={selectedUser.name}
                  onChange={(e) => handleUpdateUser('name', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Role Title &amp; Department
                </label>
                <input
                  type="text"
                  value={selectedUser.roleTitle}
                  onChange={(e) => handleUpdateUser('roleTitle', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Role Category
              </label>
              <select
                value={selectedUser.role}
                disabled={selectedUser.id === 'caroline'}
                onChange={(e) => handleUpdateUser('role', e.target.value as UserRole)}
                className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-purple-500 disabled:opacity-50"
              >
                <option value="admin">Administrator (Full Control)</option>
                <option value="hr">HR &amp; Prevailing Wage Compliance</option>
                <option value="accounting">Accounting &amp; Payroll</option>
                <option value="installer">Installation / Field Lead</option>
              </select>
              {selectedUser.id === 'caroline' && (
                <p className="text-[10px] text-purple-400 mt-1">
                  * Primary Administrator account is locked to Admin role for safety.
                </p>
              )}
            </div>

            {/* Tool Access Permissions */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Permitted Application Tools
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Control which operational modules this user can view and launch from their dashboard.
                  </p>
                </div>
                {selectedUser.id !== 'caroline' && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        handleUpdateUser(
                          'allowedTools',
                          ALL_TOOLS.map((t) => t.id)
                        )
                      }
                      className="text-[10px] text-purple-400 hover:text-purple-300 underline font-bold"
                    >
                      Select All
                    </button>
                    <span className="text-slate-600">&bull;</span>
                    <button
                      onClick={() => handleUpdateUser('allowedTools', [])}
                      className="text-[10px] text-slate-400 hover:text-slate-300 underline font-bold"
                    >
                      Deselect All
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ALL_TOOLS.map((tool) => {
                  const isAllowed =
                    selectedUser.id === 'caroline' ||
                    selectedUser.allowedTools?.includes(tool.id);

                  return (
                    <div
                      key={tool.id}
                      onClick={() => handleToggleTool(tool.id)}
                      className={`p-3 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                        isAllowed
                          ? 'bg-purple-950/40 border-purple-700/80 text-white'
                          : 'bg-slate-800/40 border-slate-800 text-slate-400 opacity-60 hover:opacity-90'
                      } ${selectedUser.id === 'caroline' ? 'cursor-default' : ''}`}
                    >
                      <div className="text-xl shrink-0 mt-0.5">{tool.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold truncate">{tool.name}</span>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold ${
                              isAllowed
                                ? 'bg-purple-600 text-white'
                                : 'border border-slate-600 text-transparent'
                            }`}
                          >
                            âœ“
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">
                          {tool.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {hasSaved && (
              <span className="text-xs text-emerald-400 font-bold flex items-center gap-1.5 animate-fadeIn">
                <span>âœ“</span>
                <span>User permissions successfully saved!</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
            >
              Close
            </button>
            <button
              onClick={handleSaveAll}
              className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition shadow-lg shadow-purple-900/40 flex items-center gap-1.5"
            >
              <span>ðŸ’¾</span>
              <span>Save Changes</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
