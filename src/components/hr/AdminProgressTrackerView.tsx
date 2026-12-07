'use client';

import React, { useState, useEffect } from 'react';
import { AppUser } from '@/lib/hr/auth';

export interface MilestoneTask {
  id: string;
  milestone_id: string;
  task_code: string;
  title: string;
  description?: string | null;
  domain_category?: string | null;
  is_completed: boolean;
  completed_at?: string | null;
  completed_by?: string | null;
  sort_order: number;
}

export interface Milestone {
  id: string;
  number: number;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  status: 'completed' | 'in_progress' | 'planned' | 'blocked';
  progress_percentage: number;
  sort_order: number;
  tasks: MilestoneTask[];
  completed_tasks_count: number;
  total_tasks_count: number;
}

interface AdminProgressTrackerViewProps {
  currentUser: AppUser;
  onSwitchToOperationsDashboard: () => void;
  onLaunchTool?: (toolId: any) => void;
}

export default function AdminProgressTrackerView({
  currentUser,
  onSwitchToOperationsDashboard,
  onLaunchTool,
}: AdminProgressTrackerViewProps) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<'all' | 'completed' | 'in_progress' | 'planned'>('all');
  const [expandedMilestones, setExpandedMilestones] = useState<Record<string, boolean>>({
    'milestone-1': false,
    'milestone-2': false,
    'milestone-3': false,
    'milestone-4': true, // Keep next up expanded by default
    'milestone-5': false,
  });
  const [isUpdatingTask, setIsUpdatingTask] = useState<string | null>(null);

  const fetchMilestones = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch('/api/hr/milestones');
      const data = await res.json();
      if (data.milestones) {
        setMilestones(data.milestones);
      } else {
        setError(data.error || 'Failed to load milestones');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to milestones service');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMilestones();
  }, []);

  const toggleTask = async (task: MilestoneTask) => {
    try {
      setIsUpdatingTask(task.id);
      const nextCompleted = !task.is_completed;

      // Optimistic update
      setMilestones((prev) =>
        prev.map((m) => {
          if (m.id !== task.milestone_id) return m;
          const updatedTasks = m.tasks.map((t) =>
            t.id === task.id ? { ...t, is_completed: nextCompleted } : t
          );
          const done = updatedTasks.filter((t) => t.is_completed).length;
          const total = updatedTasks.length;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          return {
            ...m,
            tasks: updatedTasks,
            completed_tasks_count: done,
            progress_percentage: pct,
            status: pct === 100 ? 'completed' : pct > 0 ? 'in_progress' : 'planned',
          };
        })
      );

      const res = await fetch('/api/hr/milestones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          isCompleted: nextCompleted,
          userName: currentUser.name,
        }),
      });
      const data = await res.json();
      if (data.status !== 'success') {
        fetchMilestones(); // Revert on error
      }
    } catch (err) {
      console.error('Failed to update task status:', err);
      fetchMilestones();
    } finally {
      setIsUpdatingTask(null);
    }
  };

  const toggleExpand = (milestoneId: string) => {
    setExpandedMilestones((prev) => ({
      ...prev,
      [milestoneId]: !prev[milestoneId],
    }));
  };

  // High-level statistics
  const totalMilestones = milestones.length;
  const completedMilestones = milestones.filter((m) => m.progress_percentage === 100).length;
  const inProgressMilestones = milestones.filter(
    (m) => m.progress_percentage > 0 && m.progress_percentage < 100
  ).length;

  const totalTasks = milestones.reduce((acc, m) => acc + (m.total_tasks_count || 0), 0);
  const completedTasks = milestones.reduce((acc, m) => acc + (m.completed_tasks_count || 0), 0);
  const overallPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const filteredMilestones = milestones.filter((m) => {
    if (filterCategory === 'completed') return m.progress_percentage === 100;
    if (filterCategory === 'in_progress') return m.progress_percentage > 0 && m.progress_percentage < 100;
    if (filterCategory === 'planned') return m.progress_percentage === 0;
    return true;
  });

  const hour = new Date().getHours();
  const timeOfDayGreeting =
    hour < 12
      ? 'Good morning'
      : hour < 17
      ? 'Good afternoon'
      : 'Good evening';

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-slate-950 text-white font-sans">
      {/* Top Banner / Hero Header */}
      <div className="bg-slate-900/90 border-b border-slate-800 px-6 sm:px-10 py-7 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-md bg-purple-900/60 border border-purple-600/80 text-purple-200 text-[11px] font-mono font-bold uppercase tracking-wider">
                Admin Architecture Control Map
              </span>
              <span className="text-slate-400 text-xs font-mono">&bull;</span>
              <span className="text-xs text-purple-300 font-bold">{timeOfDayGreeting}, {currentUser.name}!</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-3">
              <span>System Modernization Roadmap</span>
              <span className="text-xl">ðŸ—ºï¸</span>
            </h1>
            <p className="text-xs text-slate-400 max-w-2xl">
              Derived directly from <span className="text-purple-300 font-mono">Payroll App Architecture Audit.md</span>. Track completed structural upgrades, verify database migrations, and monitor active engineering milestones.
            </p>
          </div>

          {/* Action to switch to Traditional Operations Dashboard */}
          <div className="flex items-center gap-3 self-start md:self-center">
            <button
              onClick={onSwitchToOperationsDashboard}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-xs font-bold transition flex items-center gap-2 shadow-md hover:border-slate-600"
            >
              <span>ðŸ“Š</span>
              <span>Traditional Operations Dashboard</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>

        {/* Global Progress KPI Summary */}
        <div className="max-w-7xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-800/80">
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Total Progress</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-emerald-400 font-mono">{overallPercentage}%</span>
              <span className="text-xs text-slate-400 font-mono">({completedTasks}/{totalTasks} tasks)</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mt-2">
              <div className="bg-gradient-to-r from-purple-500 to-emerald-400 h-full rounded-full transition-all duration-500" style={{ width: `${overallPercentage}%` }}></div>
            </div>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Milestones Finished</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-white font-mono">{completedMilestones}</span>
              <span className="text-xs text-slate-400 font-mono">of {totalMilestones}</span>
            </div>
            <span className="text-[11px] text-emerald-400 font-medium mt-2 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Verified Stable
            </span>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Active Focus</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-amber-400 font-mono">
                {inProgressMilestones > 0 ? `Milestone 4` : `Milestone 4 Ready`}
              </span>
            </div>
            <span className="text-[11px] text-amber-400 font-medium mt-2 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span> Wage Determinations
            </span>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Database Migrations</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-black text-purple-400 font-mono">14</span>
              <span className="text-xs text-slate-400 font-mono">Applied Live</span>
            </div>
            <span className="text-[11px] text-purple-300 font-mono mt-2 truncate">
              Supabase CLI Synchronized
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto w-full px-6 sm:px-10 py-8 space-y-6">
        {/* Filters and Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              onClick={() => setFilterCategory('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                filterCategory === 'all'
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Milestones ({totalMilestones})
            </button>
            <button
              onClick={() => setFilterCategory('completed')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                filterCategory === 'completed'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Completed ({completedMilestones})
            </button>
            <button
              onClick={() => setFilterCategory('in_progress')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                filterCategory === 'in_progress'
                  ? 'bg-amber-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              In Progress ({inProgressMilestones})
            </button>
            <button
              onClick={() => setFilterCategory('planned')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                filterCategory === 'planned'
                  ? 'bg-slate-700 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Planned ({totalMilestones - completedMilestones - inProgressMilestones})
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const allExpanded: Record<string, boolean> = {};
                milestones.forEach((m) => (allExpanded[m.id] = true));
                setExpandedMilestones(allExpanded);
              }}
              className="text-xs text-slate-400 hover:text-white transition underline"
            >
              Expand All
            </button>
            <span className="text-slate-600">&bull;</span>
            <button
              onClick={() => setExpandedMilestones({})}
              className="text-xs text-slate-400 hover:text-white transition underline"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-xs text-slate-400 font-mono">Syncing roadmap with Supabase database...</p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="p-4 bg-rose-950/60 border border-rose-800 rounded-xl text-xs text-rose-300">
            <strong>Error:</strong> {error}
          </div>
        )}

        {/* Milestone Cards List */}
        {!isLoading && (
          <div className="space-y-5">
            {filteredMilestones.map((m) => {
              const isExpanded = Boolean(expandedMilestones[m.id]);
              const isDone = m.progress_percentage === 100;
              const isInProgress = m.progress_percentage > 0 && m.progress_percentage < 100;

              return (
                <div
                  key={m.id}
                  className={`bg-slate-900 border rounded-2xl transition overflow-hidden shadow-lg ${
                    isDone
                      ? 'border-emerald-800/60 hover:border-emerald-700'
                      : isInProgress
                      ? 'border-amber-700/80 hover:border-amber-600 shadow-amber-950/30'
                      : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {/* Milestone Header */}
                  <div
                    onClick={() => toggleExpand(m.id)}
                    className="p-5 sm:p-6 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 select-none hover:bg-slate-850 transition"
                  >
                    <div className="flex items-start sm:items-center gap-4">
                      {/* Number badge */}
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center font-mono font-black text-sm border shrink-0 ${
                          isDone
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-700/80'
                            : isInProgress
                            ? 'bg-amber-950 text-amber-300 border-amber-600 animate-pulse'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {isDone ? 'âœ“' : `M${m.number}`}
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-base font-bold text-white tracking-tight">
                            Milestone {m.number}: {m.title}
                          </h3>
                          {isDone && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/80">
                              Completed &amp; Verified
                            </span>
                          )}
                          {isInProgress && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-700">
                              Active Sprint ({m.progress_percentage}%)
                            </span>
                          )}
                          {!isDone && !isInProgress && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                              Planned
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-1">{m.subtitle || m.description}</p>
                      </div>
                    </div>

                    {/* Progress Bar & Toggle Indicator */}
                    <div className="flex items-center gap-6 sm:self-center">
                      <div className="w-36 hidden sm:block">
                        <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                          <span>{m.completed_tasks_count}/{m.total_tasks_count} tasks</span>
                          <span className={isDone ? 'text-emerald-400 font-bold' : isInProgress ? 'text-amber-400 font-bold' : ''}>
                            {m.progress_percentage}%
                          </span>
                        </div>
                        <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isDone ? 'bg-emerald-500' : isInProgress ? 'bg-amber-500' : 'bg-slate-600'
                            }`}
                            style={{ width: `${m.progress_percentage}%` }}
                          ></div>
                        </div>
                      </div>

                      <span className="text-slate-400 text-lg font-mono">
                        {isExpanded ? 'â–²' : 'â–¼'}
                      </span>
                    </div>
                  </div>

                  {/* Expanded Subtasks List */}
                  {isExpanded && (
                    <div className="border-t border-slate-800 bg-slate-950/70 p-5 sm:p-6 space-y-4">
                      {m.description && (
                        <div className="text-xs text-slate-300 bg-slate-900/60 p-3.5 rounded-xl border border-slate-800/80 leading-relaxed font-sans">
                          <strong className="text-purple-300 uppercase font-mono text-[10px] tracking-wider block mb-1">
                            Architecture Objective:
                          </strong>
                          {m.description}
                        </div>
                      )}

                      <div className="space-y-2">
                        <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider block mb-2">
                          Implementation Checklist ({m.completed_tasks_count} / {m.total_tasks_count} Subtasks)
                        </span>

                        <div className="divide-y divide-slate-800/60 border border-slate-800/80 rounded-xl overflow-hidden bg-slate-900/40">
                          {m.tasks.map((task) => (
                            <div
                              key={task.id}
                              onClick={() => toggleTask(task)}
                              className={`p-3.5 sm:px-4 flex items-start gap-3.5 cursor-pointer transition select-none hover:bg-slate-800/50 ${
                                task.is_completed ? 'bg-emerald-950/10' : ''
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={task.is_completed}
                                onChange={() => {}} // Handled by container onClick
                                disabled={isUpdatingTask === task.id}
                                className="mt-0.5 w-4 h-4 rounded text-purple-600 border-slate-700 bg-slate-900 focus:ring-purple-500 cursor-pointer"
                              />

                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-mono font-bold text-purple-400 bg-purple-950/80 px-1.5 py-0.5 rounded border border-purple-800/60 text-[10px]">
                                    {task.task_code}
                                  </span>
                                  <span
                                    className={`text-xs font-semibold ${
                                      task.is_completed
                                        ? 'text-slate-300 line-through decoration-slate-500'
                                        : 'text-white'
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                  {task.domain_category && (
                                    <span className="text-[10px] text-slate-400 font-mono bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60">
                                      {task.domain_category}
                                    </span>
                                  )}
                                </div>
                                {task.description && (
                                  <p className="text-[11px] text-slate-400 mt-1 leading-normal font-sans">
                                    {task.description}
                                  </p>
                                )}
                              </div>

                              {task.is_completed && task.completed_by && (
                                <span className="text-[10px] text-emerald-400/90 font-mono hidden md:inline shrink-0">
                                  âœ“ Signed by {task.completed_by}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
