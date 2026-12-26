import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/layout/AppShell";
import { LandingPage } from "@/features/landing/LandingPage";
import {
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from "@/features/auth/AuthPages";
import { JoinInvitePage } from "@/features/auth/JoinInvitePage";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { InboxPage } from "@/features/inbox/InboxPage";
import { ProjectsPage } from "@/features/projects/ProjectsPage";
import { MyTasksPage } from "@/features/tasks/MyTasksPage";
import { CalendarPage } from "@/features/calendar/CalendarPage";
import { DailyUpdatesPage } from "@/features/updates/DailyUpdatesPage";
import { ChatPage } from "@/features/chat/ChatPage";
import { MeetingsPage } from "@/features/meetings/MeetingsPage";
import { TeamsPage } from "@/features/teams/TeamsPage";
import { AnalyticsPage } from "@/features/analytics/AnalyticsPage";
import { IntegrationsPage } from "@/features/integrations/IntegrationsPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted-foreground">
        Restoring your Taskly session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  const pendingInvite = sessionStorage.getItem("taskly_pending_invite");
  if (pendingInvite) {
    return <Navigate to={`/join/${encodeURIComponent(pendingInvite)}`} replace />;
  }
  return <>{children}</>;
}

function GuestRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    const pendingInvite = sessionStorage.getItem("taskly_pending_invite");
    if (pendingInvite) {
      return <Navigate to={`/join/${encodeURIComponent(pendingInvite)}`} replace />;
    }
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <GuestRoute>
            <LoginPage />
          </GuestRoute>
        }
      />
      <Route
        path="/register"
        element={
          <GuestRoute>
            <RegisterPage />
          </GuestRoute>
        }
      />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/join/:code" element={<JoinInvitePage />} />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="tasks" element={<MyTasksPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="updates" element={<DailyUpdatesPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="meetings" element={<MeetingsPage />} />
        <Route path="teams" element={<TeamsPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
