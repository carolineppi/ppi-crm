import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  try {
    const { data: milestones, error: mErr } = await supabase
      .from('app_milestones')
      .select('*')
      .order('sort_order', { ascending: true });

    if (mErr) {
      return NextResponse.json({
        status: 'success',
        milestones: [],
        notice: 'Legacy app_milestones table is not part of the unified CRM schema.',
      });
    }

    const { data: tasks } = await supabase
      .from('app_milestone_tasks')
      .select('*')
      .order('sort_order', { ascending: true });

    const combined = (milestones || []).map((m: any) => {
      const mTasks = (tasks || []).filter((t: any) => t.milestone_id === m.id);
      const completedCount = mTasks.filter((t: any) => t.is_completed).length;
      const totalCount = mTasks.length;
      const calculatedPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
      return {
        ...m,
        tasks: mTasks,
        completed_tasks_count: completedCount,
        total_tasks_count: totalCount,
        progress_percentage: calculatedPct,
      };
    });

    return NextResponse.json({ status: 'success', milestones: combined });
  } catch {
    return NextResponse.json({ status: 'success', milestones: [] });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  try {
    const body = await req.json();
    const { taskId, isCompleted, userName } = body;
    if (!taskId) {
      return NextResponse.json({ error: 'taskId is required' }, { status: 400 });
    }

    const { data: updatedTask, error: tErr } = await supabase
      .from('app_milestone_tasks')
      .update({
        is_completed: Boolean(isCompleted),
        updated_at: new Date().toISOString(),
        completed_at: isCompleted ? new Date().toISOString() : null,
        completed_by: isCompleted ? userName || ctx.user.email || 'Admin' : null,
      })
      .eq('id', taskId)
      .select()
      .single();

    if (tErr) {
      return NextResponse.json({ error: tErr.message }, { status: 500 });
    }

    return NextResponse.json({ status: 'success', task: updatedTask });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
