import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import type {
  AspectRatio,
  BackgroundEffect,
  NoiseReductionSettings,
  ReframeMode,
  TextOverlay,
  TimelineClip,
  VideoAdjustments,
} from "./types/editor";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

export interface CloudProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  scriptText: string;
  voiceoverText: string;
  adjustments: VideoAdjustments;
  textOverlay: TextOverlay;
  bgEffect: BackgroundEffect;
  noiseReduction: NoiseReductionSettings;
  clips: TimelineClip[];
  clipCount: number;
  updatedAt?: { toDate?: () => Date } | null;
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
}) {
  if (!user.uid || !user.email) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const safeName = (user.displayName || user.email.split("@")[0] || "Creator").slice(0, 100);
  const safeEmail = user.email.slice(0, 160);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

function sanitizeClipsForCloud(clips: TimelineClip[]): TimelineClip[] {
  return clips.slice(0, 100).map((c) => {
    const clean: TimelineClip = {
      id: c.id.slice(0, 64),
      track: c.track,
      name: c.name.slice(0, 160),
      startTime: Number(c.startTime) || 0,
      duration: Math.max(0.2, Number(c.duration) || 1),
      trimStart: Number(c.trimStart) || 0,
      speed: Number(c.speed) || 1,
      volume: Number(c.volume) ?? 1,
      muted: Boolean(c.muted),
      clipKind: c.clipKind,
    };
    if (c.mediaId) clean.mediaId = c.mediaId.slice(0, 64);
    if (c.url && !c.url.startsWith("blob:") && !c.url.startsWith("data:")) {
      clean.url = c.url.slice(0, 500);
    }
    if (c.subtitleText) clean.subtitleText = c.subtitleText.slice(0, 300);
    if (c.musicPreset) clean.musicPreset = c.musicPreset;
    if (c.sfxKind) clean.sfxKind = c.sfxKind;
    if (c.voiceover) {
      clean.voiceover = {
        text: c.voiceover.text.slice(0, 1000),
        voiceURI: c.voiceover.voiceURI.slice(0, 160),
        voiceName: c.voiceover.voiceName.slice(0, 100),
        lang: c.voiceover.lang.slice(0, 32),
        pitch: Number(c.voiceover.pitch) || 1,
        rate: Number(c.voiceover.rate) || 1,
      };
    }
    if (c.transform) {
      clean.transform = {
        x: Number(c.transform.x) || 0,
        y: Number(c.transform.y) || 0,
        scale: Number(c.transform.scale) || 1,
        rotation: Number(c.transform.rotation) || 0,
        borderRadius: Number(c.transform.borderRadius) || 0,
        motion: c.transform.motion || "none",
      };
    }
    if (c.clipAdjustments) {
      clean.clipAdjustments = { ...c.clipAdjustments };
    }
    return clean;
  });
}

export async function listUserProjects(uid: string): Promise<CloudProjectRecord[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, "users", uid, "projects"),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CloudProjectRecord, "id">),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudProject(
  uid: string,
  projectId: string | null,
  payload: {
    title: string;
    aspectRatio: AspectRatio;
    reframeMode: ReframeMode;
    scriptText: string;
    voiceoverText: string;
    adjustments: VideoAdjustments;
    textOverlay: TextOverlay;
    bgEffect: BackgroundEffect;
    noiseReduction: NoiseReductionSettings;
    clips: TimelineClip[];
  }
): Promise<string> {
  const safeId =
    projectId && /^[a-zA-Z0-9_-]{1,128}$/.test(projectId)
      ? projectId
      : `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const path = `users/${uid}/projects/${safeId}`;
  const cleanClips = sanitizeClipsForCloud(payload.clips);

  const boundedData = {
    title: (payload.title.trim() || "Untitled Project").slice(0, 100),
    aspectRatio: payload.aspectRatio,
    reframeMode: payload.reframeMode,
    scriptText: payload.scriptText.slice(0, 5000),
    voiceoverText: payload.voiceoverText.slice(0, 5000),
    adjustments: {
      brightness: Math.min(200, Math.max(0, Number(payload.adjustments.brightness) || 100)),
      contrast: Math.min(200, Math.max(0, Number(payload.adjustments.contrast) || 100)),
      saturation: Math.min(200, Math.max(0, Number(payload.adjustments.saturation) || 100)),
      blur: Math.min(20, Math.max(0, Number(payload.adjustments.blur) || 0)),
      grayscale: Math.min(100, Math.max(0, Number(payload.adjustments.grayscale) || 0)),
      opacity: Math.min(100, Math.max(0, Number(payload.adjustments.opacity) || 100)),
    },
    textOverlay: {
      enabled: Boolean(payload.textOverlay.enabled),
      text: payload.textOverlay.text.slice(0, 200),
      fontSize: Math.min(96, Math.max(12, Number(payload.textOverlay.fontSize) || 36)),
      color: (payload.textOverlay.color || "#ffffff").slice(0, 20),
      position: payload.textOverlay.position,
      backdrop: Boolean(payload.textOverlay.backdrop),
    },
    bgEffect: {
      enabled: Boolean(payload.bgEffect.enabled),
      mode: payload.bgEffect.mode,
      intensity: Math.min(100, Math.max(0, Number(payload.bgEffect.intensity) || 50)),
    },
    noiseReduction: {
      enabled: Boolean(payload.noiseReduction.enabled),
      strength: Math.min(100, Math.max(0, Number(payload.noiseReduction.strength) || 50)),
    },
    clips: cleanClips,
    clipCount: cleanClips.length,
  };

  try {
    const ref = doc(db, "users", uid, "projects", safeId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...boundedData,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...boundedData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "projects", projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
