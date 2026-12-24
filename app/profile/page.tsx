"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "motion/react";
import {
  User,
  AtSign,
  Phone,
  Mail,
  ShieldCheck,
  Pencil,
  Save,
  X,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth, CustomUser } from "@/components/AuthProvider";
import AlertPopup from "@/components/AlertPopup";
import AvatarUploader from "@/components/AvatarUploader";
import { supabase } from "@/lib/supabase";
import { sanitizePhoneInput, isValidPhoneNumber, isSafeAvatarSrc } from "@/lib/utils";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const formatProfilePhoneDisplay = (phone: string | undefined | null): string => {
  if (!phone) return "";
  let clean = phone.trim();
  if (clean.startsWith("+8800")) {
    clean = "+880" + clean.slice(5);
  } else if (clean.startsWith("8800")) {
    clean = "880" + clean.slice(4);
  }
  return clean;
};

interface ProfileRecord {
  id: string;
  name: string;
  username: string;
  phone: string;
  email: string;
  role: string;
  org_id?: string;
  avatar_url?: string | null;
}

const isMissingAvatarColumnError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || err.details || "").toLowerCase();
  return code === "42703" || code === "PGRST204" || (msg.includes("avatar_url") && (msg.includes("column") || msg.includes("schema cache")));
};

export default function MyProfilePage() {
  const { user, userRole } = useAuth();

  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [hasDbRecord, setHasDbRecord] = useState<boolean>(true);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Edit Profile States
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editName, setEditName] = useState<string>("");
  const [editUsername, setEditUsername] = useState<string>("");
  const [editPhone, setEditPhone] = useState<string>("");
  const [editEmail, setEditEmail] = useState<string>("");
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);

  // Change Password States
  const [currentPassword, setCurrentPassword] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showCurrentPassword, setShowCurrentPassword] = useState<boolean>(false);
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [isChangingPassword, setIsChangingPassword] = useState<boolean>(false);

  const [alertConfig, setAlertConfig] = useState<{
    isOpen: boolean;
    message: string;
    type: "success" | "error" | "warning" | "info";
  }>({
    isOpen: false,
    message: "",
    type: "success",
  });

  const hydrateFromAuthUser = useCallback((u: CustomUser): ProfileRecord => ({
    id: u.id,
    name: u.name || "",
    username: u.username || "",
    phone: formatProfilePhoneDisplay(u.phone),
    email: u.email || "",
    role: u.role || userRole?.name || "Member",
    org_id: u.org_id,
    avatar_url: isSafeAvatarSrc(u.avatar_url) ? u.avatar_url : null,
  }), [userRole?.name]);

  const fetchMyProfile = useCallback(async () => {
    if (!user) {
      setIsLoadingProfile(false);
      return;
    }

    setIsLoadingProfile(true);
    setLoadError(null);

    try {
      const lookupUser = async (selectCols: string) => {
        // Lookup strictly via parameterized .eq() filters (never string-interpolated .or())
        if (user.id && UUID_REGEX.test(user.id)) {
          const { data, error } = await supabase
            .from("custom_users")
            .select(selectCols)
            .eq("id", user.id)
            .maybeSingle();
          if (error) throw error;
          if (data) return data;
        }
        if (user.email) {
          const { data, error } = await supabase
            .from("custom_users")
            .select(selectCols)
            .eq("email", user.email)
            .maybeSingle();
          if (error) throw error;
          if (data) return data;
        }
        if (user.phone) {
          const { data, error } = await supabase
            .from("custom_users")
            .select(selectCols)
            .eq("phone", user.phone)
            .maybeSingle();
          if (error) throw error;
          if (data) return data;
        }
        if (user.username) {
          const { data, error } = await supabase
            .from("custom_users")
            .select(selectCols)
            .eq("username", user.username)
            .maybeSingle();
          if (error) throw error;
          if (data) return data;
        }
        return null;
      };

      let dbUser: any = null;
      try {
        dbUser = await lookupUser("id, name, username, email, phone, role, org_id, avatar_url");
      } catch (lookupErr: any) {
        if (isMissingAvatarColumnError(lookupErr)) {
          dbUser = await lookupUser("id, name, username, email, phone, role, org_id");
        } else {
          throw lookupErr;
        }
      }

      if (dbUser) {
        setHasDbRecord(true);
        const resolvedAvatar =
          dbUser.avatar_url !== undefined
            ? (isSafeAvatarSrc(dbUser.avatar_url) ? dbUser.avatar_url : null)
            : (isSafeAvatarSrc(user.avatar_url) ? user.avatar_url : null);
        setProfile({
          id: dbUser.id,
          name: dbUser.name || "",
          username: dbUser.username || "",
          phone: formatProfilePhoneDisplay(dbUser.phone),
          email: dbUser.email || "",
          role: dbUser.role || userRole?.name || "Member",
          org_id: dbUser.org_id || user.org_id,
          avatar_url: resolvedAvatar,
        });
      } else {
        setHasDbRecord(false);
        setProfile(hydrateFromAuthUser(user));
      }
    } catch (err: any) {
      console.error("Failed to load profile:", err);
      setLoadError(err?.message || "Could not load your latest profile details.");
      setProfile(hydrateFromAuthUser(user));
    } finally {
      setIsLoadingProfile(false);
    }
  }, [user, hydrateFromAuthUser, userRole?.name]);

  useEffect(() => {
    fetchMyProfile();
  }, [fetchMyProfile]);

  const startEditing = () => {
    if (!profile) return;
    setEditName(profile.name || "");
    setEditUsername(profile.username || "");
    setEditPhone(sanitizePhoneInput(formatProfilePhoneDisplay(profile.phone)));
    setEditEmail(profile.email || "");
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;

    const trimmedName = editName.trim();
    const trimmedUsername = editUsername.trim();
    const trimmedEmail = editEmail.trim();
    const sanitizedPhone = sanitizePhoneInput(editPhone);

    if (!trimmedName) {
      setAlertConfig({
        isOpen: true,
        message: "Full Name is required.",
        type: "warning",
      });
      return;
    }

    if (sanitizedPhone && !isValidPhoneNumber(sanitizedPhone)) {
      setAlertConfig({
        isOpen: true,
        message: "Phone number must contain only digits and an optional leading '+' (no spaces or special characters).",
        type: "warning",
      });
      return;
    }

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setAlertConfig({
        isOpen: true,
        message: "Please enter a valid email address.",
        type: "warning",
      });
      return;
    }

    const normalizedPhone = formatProfilePhoneDisplay(sanitizedPhone);
    const targetId = profile.id;

    setIsSavingProfile(true);
    try {
      if (hasDbRecord && UUID_REGEX.test(targetId)) {
        // Check for duplicate username/phone/email on other accounts via parameterized queries
        if (trimmedUsername) {
          const { data: dupUsername, error: dupErr } = await supabase
            .from("custom_users")
            .select("id")
            .eq("username", trimmedUsername)
            .neq("id", targetId)
            .maybeSingle();
          if (dupErr) throw dupErr;
          if (dupUsername) {
            throw new Error("That username is already in use by another account.");
          }
        }

        if (normalizedPhone) {
          const { data: dupPhone, error: dupErr } = await supabase
            .from("custom_users")
            .select("id")
            .eq("phone", normalizedPhone)
            .neq("id", targetId)
            .maybeSingle();
          if (dupErr) throw dupErr;
          if (dupPhone) {
            throw new Error("That phone number is already registered to another account.");
          }
        }

        if (trimmedEmail) {
          const { data: dupEmail, error: dupErr } = await supabase
            .from("custom_users")
            .select("id")
            .eq("email", trimmedEmail)
            .neq("id", targetId)
            .maybeSingle();
          if (dupErr) throw dupErr;
          if (dupEmail) {
            throw new Error("That email address is already registered to another account.");
          }
        }

        // Explicitly allowlist only personal profile fields (never role, org_id, or permissions)
        const { error: updateError } = await supabase
          .from("custom_users")
          .update({
            name: trimmedName,
            username: trimmedUsername || null,
            phone: normalizedPhone || null,
            email: trimmedEmail || null,
          })
          .eq("id", targetId);

        if (updateError) throw updateError;
      }

      const updatedProfile: ProfileRecord = {
        ...profile,
        name: trimmedName,
        username: trimmedUsername,
        phone: normalizedPhone,
        email: trimmedEmail,
      };
      setProfile(updatedProfile);

      // Sync updated identity into local session cache without modifying role or org_id
      const updatedSessionUser: CustomUser = {
        ...user,
        id: profile.id,
        name: trimmedName,
        username: trimmedUsername || undefined,
        phone: normalizedPhone || undefined,
        email: trimmedEmail || undefined,
      };
      try {
        localStorage.setItem("custom_user", JSON.stringify(updatedSessionUser));
        window.dispatchEvent(new Event("custom_user_updated"));
      } catch (storageErr) {
        console.warn("Could not sync updated user to localStorage:", storageErr);
      }

      setIsEditing(false);
      toast.success("Profile updated successfully.");
    } catch (err: any) {
      setAlertConfig({
        isOpen: true,
        message: err?.message || "Failed to update profile.",
        type: "error",
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      setAlertConfig({
        isOpen: true,
        message: "You must be signed in to change your password.",
        type: "error",
      });
      return;
    }

    if (!currentPassword) {
      setAlertConfig({
        isOpen: true,
        message: "Please enter your current password.",
        type: "warning",
      });
      return;
    }

    if (newPassword.length < 6) {
      setAlertConfig({
        isOpen: true,
        message: "New password must be at least 6 characters long.",
        type: "warning",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setAlertConfig({
        isOpen: true,
        message: "New passwords do not match.",
        type: "error",
      });
      return;
    }

    if (!hasDbRecord || !UUID_REGEX.test(profile.id)) {
      setAlertConfig({
        isOpen: true,
        message: "Password updates require a registered database account.",
        type: "warning",
      });
      return;
    }

    setIsChangingPassword(true);
    try {
      // Verify current password strictly against the signed-in user's own ID
      const { data: verifiedUser, error: verifyError } = await supabase
        .from("custom_users")
        .select("id")
        .eq("id", profile.id)
        .eq("password", currentPassword)
        .maybeSingle();

      if (verifyError) throw verifyError;
      if (!verifiedUser) {
        throw new Error("Incorrect current password.");
      }

      const { error: updateError } = await supabase
        .from("custom_users")
        .update({ password: newPassword })
        .eq("id", verifiedUser.id);

      if (updateError) throw updateError;

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      toast.success("Password updated successfully.");
    } catch (err: any) {
      setAlertConfig({
        isOpen: true,
        message: err?.message || "Failed to update password.",
        type: "error",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const syncAvatarToSession = (nextAvatarUrl: string | null) => {
    if (!user || !profile) return;
    setProfile((prev) => (prev ? { ...prev, avatar_url: nextAvatarUrl } : prev));
    const updatedSessionUser: CustomUser = {
      ...user,
      id: profile.id,
      avatar_url: nextAvatarUrl,
    };
    try {
      localStorage.setItem("custom_user", JSON.stringify(updatedSessionUser));
      window.dispatchEvent(new Event("custom_user_updated"));
    } catch (storageErr) {
      console.warn("Could not sync avatar to localStorage:", storageErr);
    }
  };

  const handleSaveAvatar = async (blob: Blob, dataUrl: string) => {
    if (!user || !profile) return;
    let finalAvatarUrl = dataUrl;

    // Prefer Supabase Storage bucket 'avatars', falling back cleanly to compressed 400x400 JPEG data URL
    try {
      const safeId = (profile.id || "user").replace(/[^a-zA-Z0-9_-]/g, "");
      const filePath = `avatar-${safeId}-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, blob, { contentType: "image/jpeg", upsert: true });

      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage
          .from("avatars")
          .getPublicUrl(filePath);
        if (publicUrlData?.publicUrl && isSafeAvatarSrc(publicUrlData.publicUrl)) {
          finalAvatarUrl = publicUrlData.publicUrl;
        }
      }
    } catch (storageErr) {
      console.warn("Avatar storage upload fallback to data URL:", storageErr);
    }

    let persistedToDb = false;
    let missingColumn = false;

    if (hasDbRecord && UUID_REGEX.test(profile.id)) {
      const { error: updateError } = await supabase
        .from("custom_users")
        .update({ avatar_url: finalAvatarUrl })
        .eq("id", profile.id);

      if (updateError) {
        if (isMissingAvatarColumnError(updateError)) {
          missingColumn = true;
        } else {
          throw updateError;
        }
      } else {
        persistedToDb = true;
      }
    }

    syncAvatarToSession(finalAvatarUrl);

    if (missingColumn) {
      toast.warning("Avatar saved on this device. Add the avatar_url column in Supabase to sync across devices.");
    } else if (persistedToDb) {
      toast.success("Profile picture updated successfully.");
    } else {
      toast.success("Profile picture updated locally.");
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user || !profile) return;
    if (hasDbRecord && UUID_REGEX.test(profile.id)) {
      const { error: updateError } = await supabase
        .from("custom_users")
        .update({ avatar_url: null })
        .eq("id", profile.id);

      if (updateError && !isMissingAvatarColumnError(updateError)) {
        throw updateError;
      }
    }

    syncAvatarToSession(null);
    toast.success("Profile picture removed.");
  };

  const displayName = profile?.name || user?.name || user?.username || user?.email?.split("@")[0] || "User";
  const displayRole = profile?.role || userRole?.name || user?.role || "Member";

  return (
    <DashboardLayout>
      <div className="w-full space-y-6 xl:max-w-4xl xl:mx-auto">
        {loadError && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-sm">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Profile Identity Card */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.08)] p-5 sm:p-8"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 min-w-0">
              <AvatarUploader
                avatarUrl={profile?.avatar_url ?? user?.avatar_url ?? null}
                displayName={displayName}
                onSave={handleSaveAvatar}
                onRemove={handleRemoveAvatar}
                onError={(message) =>
                  setAlertConfig({ isOpen: true, message, type: "warning" })
                }
                disabled={isLoadingProfile || !profile}
              />
              <div className="min-w-0 sm:border-l sm:border-slate-100 sm:dark:border-slate-800 sm:pl-5">
                <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-slate-100 truncate">
                  {displayName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-200/70 dark:border-slate-700">
                    <ShieldCheck size={13} className="text-amber-600 dark:text-amber-400" />
                    {displayRole}
                  </span>
                  {profile?.username && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                      <AtSign size={12} />
                      {profile.username}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {!isLoadingProfile && profile && !isEditing && (
              <button
                type="button"
                id="btn-edit-profile"
                onClick={startEditing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl text-sm font-bold hover:bg-slate-800 dark:hover:bg-slate-200 transition-all shadow-sm active:scale-[0.98] shrink-0 cursor-pointer"
              >
                <Pencil size={15} />
                Edit Profile
              </button>
            )}
          </div>
        </motion.section>

        {/* Personal Information Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.04 }}
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.08)] p-5 sm:p-8"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <User size={18} />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                Personal Information
              </h3>
            </div>
            {isEditing && (
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Editing Mode
              </span>
            )}
          </div>

          {isLoadingProfile ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 animate-pulse">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="h-3 w-20 bg-slate-200 dark:bg-slate-700 rounded mb-2.5" />
                  <div className="h-5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                </div>
              ))}
            </div>
          ) : !profile ? (
            <div className="py-8 text-center text-slate-500 dark:text-slate-400 text-sm">
              Please sign in to view your profile.
            </div>
          ) : isEditing ? (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="profile-name-input"
                    className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="profile-name-input"
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-username-input"
                    className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    User Name
                  </label>
                  <div className="relative">
                    <AtSign size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="profile-username-input"
                      type="text"
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      placeholder="Choose a username"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-phone-input"
                    className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="profile-phone-input"
                      type="tel"
                      inputMode="tel"
                      pattern="^\+?\d+$"
                      title="Only digits and an optional leading '+' are allowed"
                      value={editPhone}
                      onChange={(e) => setEditPhone(sanitizePhoneInput(e.target.value))}
                      placeholder="+8801XXXXXXXXX"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-email-input"
                    className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      id="profile-email-input"
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all font-medium"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={cancelEditing}
                  disabled={isSavingProfile}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-all cursor-pointer"
                >
                  <X size={16} />
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-profile"
                  disabled={isSavingProfile}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-amber-600/20 active:scale-[0.98] cursor-pointer"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save size={16} />
                      Save Profile
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <User size={13} />
                  Full Name
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1.5 break-words">
                  {profile.name || "Not set"}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <AtSign size={13} />
                  User Name
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1.5 break-words">
                  {profile.username || "Not set"}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Phone size={13} />
                  Phone Number
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1.5 break-words">
                  {profile.phone || "Not set"}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Mail size={13} />
                  Email Address
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1.5 break-all">
                  {profile.email || "Not set"}
                </p>
              </div>
            </div>
          )}
        </motion.section>

        {/* Change Password Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08 }}
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.08)] p-5 sm:p-8"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4 mb-6">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
              <Lock size={18} />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              Change Password
            </h3>
          </div>

          <form onSubmit={handleChangePassword} className="max-w-md space-y-4">
            <div>
              <label
                htmlFor="current-password-input"
                className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Current Password
              </label>
              <div className="relative">
                <input
                  id="current-password-input"
                  type={showCurrentPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full px-4 pr-11 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                >
                  {showCurrentPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="new-password-input"
                className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password-input"
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-4 pr-11 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                >
                  {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password-input"
                className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="confirm-password-input"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-4 pr-11 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="btn-update-password"
              disabled={isChangingPassword || !hasDbRecord}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 mt-2 px-6 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-amber-600/20 active:scale-[0.98] cursor-pointer"
            >
              {isChangingPassword ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} />
                  Update Password
                </>
              )}
            </button>

            {!isLoadingProfile && !hasDbRecord && (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                Password changes are unavailable for local-only sessions without a matching account record.
              </p>
            )}
          </form>
        </motion.section>
      </div>

      <AlertPopup
        isOpen={alertConfig.isOpen}
        onClose={() => setAlertConfig((prev) => ({ ...prev, isOpen: false }))}
        message={alertConfig.message}
        type={alertConfig.type}
      />
    </DashboardLayout>
  );
}
