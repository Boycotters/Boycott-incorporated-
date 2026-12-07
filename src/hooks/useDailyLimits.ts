import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

interface DailyActivityStatus {
  partnered_tasks: { completed: number; max: number; remaining: number };
  regular_tasks: { completed: number; max: number; remaining: number };
  surveys: { completed: number; max: number; remaining: number };
  videos: { completed: number; max: number; remaining: number };
  games: { completed: number; max: number; remaining: number };
  total_points: { earned: number; max: number; remaining: number };
  is_weekend: boolean;
  has_campaign: boolean;
}

export function useDailyLimits() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['daily-activity-status', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      
      const { data, error } = await supabase.rpc('get_daily_activity_status', {
        p_user_id: user.id
      });
      
      if (error) throw error;
      return data as unknown as DailyActivityStatus;
    },
    enabled: !!user?.id,
    refetchInterval: 10000,
  });

  // Realtime: refetch instantly when this user's daily limit row changes
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`daily-limits-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'daily_activity_limits',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        queryClient.invalidateQueries({ queryKey: ['daily-activity-status', user.id] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, queryClient]);

  const canDoActivity = (type: 'partnered_tasks' | 'regular_tasks' | 'surveys' | 'videos' | 'games') => {
    if (!data) return false;
    
    // Block on weekends without campaign
    if (data.is_weekend && !data.has_campaign) return false;
    
    return data[type].remaining > 0 && data.total_points.remaining > 0;
  };

  const getRemainingForActivity = (type: 'partnered_tasks' | 'regular_tasks' | 'surveys' | 'videos' | 'games') => {
    if (!data) return { count: 0, points: 0 };
    return {
      count: data[type].remaining,
      points: data.total_points.remaining
    };
  };

  const isWeekendBlocked = data ? (data.is_weekend && !data.has_campaign) : false;
  
  // Daily cap: 400 with campaign, 200 without
  const effectiveMaxPoints = data?.has_campaign ? 400 : 200;

  return {
    data,
    isLoading,
    refetch,
    canDoActivity,
    getRemainingForActivity,
    hasReachedDailyCap: data ? data.total_points.remaining <= 0 : false,
    totalPointsEarned: data?.total_points.earned ?? 0,
    totalPointsRemaining: data?.total_points.remaining ?? effectiveMaxPoints,
    maxDailyPoints: effectiveMaxPoints,
    isWeekend: data?.is_weekend ?? false,
    hasCampaign: data?.has_campaign ?? false,
    isWeekendBlocked,
  };
}
