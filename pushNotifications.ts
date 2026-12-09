import { getFreshIdToken } from './firebase';
import { getDomainTenantId } from './cloudSync';
import type { Notice } from '../types';

export interface PushLinkedStudentTarget {
  className?: string;
  section?: string;
}

export interface PushSyncResult {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

function getPushApiBase(): string {
  const configured = ((import.meta as any).env?.VITE_SAAS_API_BASE || '').trim();
  return configured ? configured.replace(/\/+$/, '') : '';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission;
}

async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch(`${getPushApiBase()}/api/push/vapid-public-key`);
    if (!res.ok) return null;
    const json = await res.json();
    return typeof json?.publicKey === 'string' && json.publicKey.trim() ? json.publicKey.trim() : null;
  } catch {
    return null;
  }
}

async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) {
      return await navigator.serviceWorker.ready;
    }
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const reg = await ensureServiceWorkerRegistration();
  if (!reg) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function syncPushSubscriptionToServer(params: {
  schoolId?: string | null;
  role: string;
  linkedStudents?: PushLinkedStudentTarget[];
}): Promise<PushSyncResult> {
  if (!isWebPushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false };
  }

  const permission = Notification.permission;
  if (permission !== 'granted') {
    return { supported: true, permission, subscribed: false };
  }

  const token = await getFreshIdToken().catch(() => null);
  if (!token) {
    return { supported: true, permission, subscribed: false };
  }

  const reg = await ensureServiceWorkerRegistration();
  if (!reg) {
    return { supported: true, permission, subscribed: false };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const publicKey = await fetchVapidPublicKey();
      if (!publicKey) {
        return { supported: true, permission, subscribed: false };
      }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const subJson = sub.toJSON();
    const schoolId = (params.schoolId || '').trim() || getDomainTenantId();
    const res = await fetch(`${getPushApiBase()}/api/push/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        schoolId,
        role: params.role,
        linkedStudents: params.linkedStudents || [],
        subscription: subJson,
      }),
    });

    return {
      supported: true,
      permission,
      subscribed: res.ok,
    };
  } catch {
    return { supported: true, permission, subscribed: false };
  }
}

export async function enableBackgroundVoiceCalls(params: {
  schoolId?: string | null;
  role: string;
  linkedStudents?: PushLinkedStudentTarget[];
}): Promise<PushSyncResult> {
  if (!isWebPushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return { supported: true, permission, subscribed: false };
  }

  return await syncPushSubscriptionToServer(params);
}

export async function disableBackgroundVoiceCalls(): Promise<boolean> {
  const sub = await getCurrentPushSubscription();
  if (!sub) return true;
  const endpoint = sub.endpoint;
  try {
    await sub.unsubscribe();
  } catch {
    // Continue server cleanup
  }
  try {
    await fetch(`${getPushApiBase()}/api/push/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // Ignore network cleanup failures
  }
  return true;
}

export async function dispatchBackgroundVoiceCallPush(params: {
  schoolId?: string | null;
  schoolName: string;
  notice: Notice;
}): Promise<{ ok: boolean; sentCount: number; totalMatched: number }> {
  try {
    const token = await getFreshIdToken().catch(() => null);
    if (!token) {
      return { ok: false, sentCount: 0, totalMatched: 0 };
    }
    const schoolId = (params.schoolId || '').trim() || getDomainTenantId();
    const res = await fetch(`${getPushApiBase()}/api/push/send-voice-call`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        schoolId,
        schoolName: params.schoolName,
        notice: params.notice,
      }),
    });
    if (!res.ok) {
      return { ok: false, sentCount: 0, totalMatched: 0 };
    }
    const json = await res.json();
    return {
      ok: Boolean(json?.success),
      sentCount: Number(json?.sentCount) || 0,
      totalMatched: Number(json?.totalMatched) || 0,
    };
  } catch {
    return { ok: false, sentCount: 0, totalMatched: 0 };
  }
}

export async function fetchPublicVoiceNoticeFromPush(params: {
  schoolId: string;
  noticeId: string;
  vtoken: string;
}): Promise<{ schoolId: string; schoolName: string; notice: Notice } | null> {
  try {
    const url = `${getPushApiBase()}/api/push/voice-notice/${encodeURIComponent(
      params.schoolId
    )}/${encodeURIComponent(params.noticeId)}?vtoken=${encodeURIComponent(params.vtoken)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.success || !json?.notice) return null;
    return {
      schoolId: String(json.schoolId || params.schoolId),
      schoolName: String(json.schoolName || 'SmartSchoolBD'),
      notice: json.notice as Notice,
    };
  } catch {
    return null;
  }
}
