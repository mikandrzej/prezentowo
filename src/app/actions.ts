"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { run, str, type ActionState } from "@/server/action";
import { AppError } from "@/server/errors";
import { openRegistration } from "@/server/config";
import { currentSessionToken, endSession, requireUser, startSession } from "@/server/session";
import * as users from "@/server/users";
import * as account from "@/server/account";
import { mailEnabled } from "@/server/mail";
import * as persons from "@/server/persons";
import * as wishes from "@/server/wishes";
import * as claims from "@/server/claims";
import * as circles from "@/server/circles";
import * as notifications from "@/server/notifications";
import { fetchLinkPreview } from "@/server/linkPreview";
import { parsePrice } from "@/lib/money";
import type { ObsoleteReason } from "@/generated/prisma/enums";

function refresh() {
  revalidatePath("/", "layout");
}

function price(fd: FormData, key: string) {
  const v = parsePrice(str(fd, key));
  if (Number.isNaN(v)) throw new AppError("Podaj kwotę jako liczbę, np. 149,99.");
  return v;
}

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

// ——— Konto ———

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await users.verifyCredentials(str(fd, "login"), str(fd, "password"));
    if (!user) throw new AppError("Nieprawidłowy login, email lub hasło.");
    if (!user.emailVerifiedAt) {
      return {
        error: "Konto nie jest jeszcze potwierdzone. Kliknij link z maila, który wysłaliśmy po rejestracji.",
        data: { unverified: true },
      };
    }
    await startSession(user.id);
    const invite = str(fd, "invite");
    if (invite) await circles.joinCircleWithInvite(user.id, invite).catch(() => {});
    redirect(user.mustChangePassword ? "/zmien-haslo" : safeNext(str(fd, "next")));
  });
}

export async function registerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const invite = str(fd, "invite");
    if (!openRegistration() && !(invite && (await circles.findValidInvite(invite)))) {
      throw new AppError("Rejestracja jest możliwa tylko z ważnego zaproszenia.");
    }
    if (str(fd, "password") !== str(fd, "password2")) throw new AppError("Hasła się nie zgadzają.");
    const user = await users.registerUser({
      login: str(fd, "login"),
      displayName: str(fd, "displayName"),
      password: str(fd, "password"),
      email: str(fd, "email"),
      requireEmail: true,
      // bez skonfigurowanego SMTP nie da się wysłać linku, więc konto jest od razu aktywne
      verified: !mailEnabled(),
    });
    if (!user.emailVerifiedAt) {
      await users.sendVerificationEmail(user.id, invite);
      redirect(`/potwierdz-email?wyslano=${encodeURIComponent(user.email ?? "")}`);
    }
    await startSession(user.id);
    if (invite) {
      const circleId = await circles.joinCircleWithInvite(user.id, invite);
      redirect(`/grona/${circleId}`);
    }
    redirect("/grona?witaj=1");
  });
}

export async function forgotPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const identifier = str(fd, "identifier");
    if (!identifier.trim()) throw new AppError("Podaj login lub adres email.");
    await users.requestPasswordReset(identifier);
    return {
      ok: "Jeśli konto istnieje i ma adres email, wysłaliśmy na niego link do ustawienia nowego hasła. Sprawdź skrzynkę (także spam).",
    };
  });
}

export async function resetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    if (str(fd, "password") !== str(fd, "password2")) throw new AppError("Hasła się nie zgadzają.");
    const user = await users.resetPasswordWithToken(str(fd, "token"), str(fd, "password"));
    await startSession(user.id);
    redirect("/");
  });
}

export async function resendVerificationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const identifier = str(fd, "identifier");
    if (!identifier.trim()) throw new AppError("Podaj login lub adres email.");
    await users.resendVerification(identifier);
    return { ok: "Jeśli konto czeka na potwierdzenie, wysłaliśmy nowy link. Sprawdź skrzynkę (także spam)." };
  });
}

export async function confirmEmailAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { userId, inviteToken } = await users.confirmEmail(str(fd, "token"));
    await startSession(userId);
    if (inviteToken) {
      const circleId = await circles.joinCircleWithInvite(userId, inviteToken).catch(() => null);
      if (circleId) redirect(`/grona/${circleId}`);
    }
    redirect("/grona?witaj=1");
  });
}

export async function deleteAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    if (str(fd, "confirm").trim().toUpperCase() !== "USUŃ") throw new AppError("Wpisz USUŃ, aby potwierdzić.");
    await account.deleteAccount(user.id, str(fd, "password"));
    await endSession();
    redirect("/logowanie?usunieto=1");
  });
}

export async function logoutAction() {
  await endSession();
  redirect("/logowanie");
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser({ allowPasswordChange: true });
    if (str(fd, "password") !== str(fd, "password2")) throw new AppError("Hasła się nie zgadzają.");
    const forced = user.mustChangePassword;
    await users.changePassword(user.id, forced ? null : str(fd, "current"), str(fd, "password"));
    // pozostałe urządzenia zostają wylogowane, to zostaje zalogowane
    await users.deleteOtherSessions(user.id, await currentSessionToken());
    if (forced) redirect("/");
    return { ok: "Hasło zostało zmienione. Inne urządzenia zostały wylogowane." };
  });
}

export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await users.updateProfile(user.id, {
      displayName: str(fd, "displayName"),
      email: str(fd, "email"),
      emailNotifications: fd.get("emailNotifications") === "on",
    });
    refresh();
    return { ok: "Zapisano." };
  });
}

// ——— Administracja ———

export async function adminResetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const admin = await requireUser();
    const password = await users.adminResetPassword(admin.id, str(fd, "userId"));
    refresh();
    return { ok: `Hasło tymczasowe: ${password}`, data: { password } };
  });
}

export async function adminVerifyEmailAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const admin = await requireUser();
    await users.adminVerifyEmail(admin.id, str(fd, "userId"));
    refresh();
  });
}

export async function adminSetAdminAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const admin = await requireUser();
    await users.adminSetAdmin(admin.id, str(fd, "userId"), str(fd, "isAdmin") === "true");
    refresh();
  });
}

// ——— Osoby ———

export async function createPersonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const person = await persons.createPerson(user.id, {
      name: str(fd, "name"),
      circleIds: fd.getAll("circleIds").map(String),
      viewerIds: fd.getAll("viewerIds").map(String),
    });
    refresh();
    redirect(`/osoby/${person.id}`);
  });
}

export async function updatePersonCardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await persons.updatePersonCard(user.id, str(fd, "personId"), {
      name: fd.has("name") ? str(fd, "name") : undefined,
      card: {
        clothingSize: str(fd, "clothingSize"),
        shoeSize: str(fd, "shoeSize"),
        colors: str(fd, "colors"),
        interests: str(fd, "interests"),
        dontBuy: str(fd, "dontBuy"),
        allergies: str(fd, "allergies"),
        notes: str(fd, "notes"),
      },
    });
    refresh();
    return { ok: "Zapisano kartę." };
  });
}

export async function setVisibilityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await persons.setPersonVisibility(
      user.id,
      str(fd, "personId"),
      fd.getAll("circleIds").map(String),
      fd.getAll("viewerIds").map(String),
    );
    refresh();
    return { ok: "Zapisano widoczność." };
  });
}

export async function addManagerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const managerId = str(fd, "userId");
    if (!managerId) throw new AppError("Wybierz osobę.");
    await persons.addManager(user.id, str(fd, "personId"), managerId);
    refresh();
    return { ok: "Dodano współopiekuna." };
  });
}

export async function removeManagerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const personId = str(fd, "personId");
    const managerId = str(fd, "userId");
    await persons.removeManager(user.id, personId, managerId);
    refresh();
    if (managerId === user.id) redirect("/");
  });
}

export async function deletePersonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await persons.deletePerson(user.id, str(fd, "personId"));
    refresh();
    redirect("/");
  });
}

// ——— Życzenia ———

function wishInput(fd: FormData): wishes.WishInput {
  return {
    title: str(fd, "title"),
    description: str(fd, "description"),
    url: str(fd, "url"),
    imageUrl: str(fd, "imageUrl"),
    priceGrosze: price(fd, "price"),
    priority: Number(str(fd, "priority") || 2),
  };
}

export async function createWishAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const personId = str(fd, "personId");
    if (str(fd, "offList") === "true") {
      const wish = await wishes.createOffListGift(user.id, personId, wishInput(fd));
      refresh();
      redirect(`/zyczenia/${wish.id}`);
    }
    await wishes.createWish(user.id, personId, wishInput(fd));
    refresh();
    redirect(`/osoby/${personId}`);
  });
}

export async function updateWishAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const wishId = str(fd, "wishId");
    await wishes.updateWish(user.id, wishId, wishInput(fd));
    refresh();
    redirect(`/zyczenia/${wishId}`);
  });
}

export async function markObsoleteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const reason = str(fd, "reason") as ObsoleteReason;
    if (!["RECEIVED", "NOT_WANTED", "OTHER"].includes(reason)) throw new AppError("Wybierz powód.");
    await wishes.markObsolete(user.id, str(fd, "wishId"), reason, str(fd, "comment"));
    refresh();
  });
}

export async function deleteWishAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const { wish } = await wishes.getWishWithRole(user.id, str(fd, "wishId"));
    await wishes.deleteWish(user.id, wish.id);
    refresh();
    redirect(`/osoby/${wish.personId}`);
  });
}

export async function restoreWishAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await wishes.restoreWish(user.id, str(fd, "wishId"));
    refresh();
  });
}

export async function linkPreviewAction(url: string) {
  await requireUser();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
  } catch {
    return { error: "Podaj pełny adres zaczynający się od http:// lub https://" };
  }
  try {
    const preview = await fetchLinkPreview(url);
    if (!preview.title && !preview.imageUrl && preview.priceGrosze == null) {
      return { error: "Nie udało się odczytać danych ze strony. Uzupełnij pola ręcznie." };
    }
    return { preview };
  } catch {
    return { error: "Nie udało się pobrać strony. Uzupełnij pola ręcznie." };
  }
}

export async function postChatAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await wishes.postChatMessage(user.id, str(fd, "wishId"), str(fd, "body"));
    refresh();
    return { ok: "" };
  });
}

// ——— Rezerwacje i zrzutki ———

export async function reserveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const type = str(fd, "type") === "GROUP" ? "GROUP" : "SOLO";
    await claims.reserveWish(user.id, str(fd, "wishId"), {
      type,
      targetGrosze: type === "GROUP" ? price(fd, "target") : null,
      myAmountGrosze: type === "GROUP" ? price(fd, "myAmount") : null,
    });
    refresh();
  });
}

export async function convertToGroupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.convertToGroup(user.id, str(fd, "wishId"), price(fd, "target"));
    refresh();
  });
}

export async function updateTargetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.updateGroupTarget(user.id, str(fd, "wishId"), price(fd, "target"));
    refresh();
  });
}

export async function contributeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.contribute(user.id, str(fd, "wishId"), price(fd, "amount"));
    refresh();
  });
}

export async function leaveGroupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.leaveGroup(user.id, str(fd, "wishId"));
    refresh();
  });
}

export async function settleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.setContributionSettled(user.id, str(fd, "wishId"), str(fd, "userId"), str(fd, "settled") === "true");
    refresh();
  });
}

export async function cancelClaimAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.cancelClaim(user.id, str(fd, "wishId"));
    refresh();
  });
}

export async function purchasedAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await claims.markPurchased(user.id, str(fd, "wishId"), str(fd, "purchased") === "true");
    refresh();
  });
}

// ——— Grona ———

export async function createCircleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const circle = await circles.createCircle(user.id, str(fd, "name"));
    refresh();
    redirect(`/grona/${circle.id}`);
  });
}

export async function renameCircleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await circles.renameCircle(user.id, str(fd, "circleId"), str(fd, "name"));
    refresh();
    return { ok: "Zapisano." };
  });
}

export async function createInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await circles.createInvite(user.id, str(fd, "circleId"));
    refresh();
  });
}

export async function revokeInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await circles.revokeInvite(user.id, str(fd, "inviteId"));
    refresh();
  });
}

export async function setCanInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await circles.setCanInvite(user.id, str(fd, "circleId"), str(fd, "userId"), str(fd, "canInvite") === "true");
    refresh();
  });
}

export async function transferOwnershipAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await circles.transferOwnership(user.id, str(fd, "circleId"), str(fd, "userId"));
    refresh();
  });
}

export async function joinCircleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const circleId = await circles.joinCircleWithInvite(user.id, str(fd, "token"));
    refresh();
    redirect(`/grona/${circleId}`);
  });
}

export async function removeMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const memberId = str(fd, "userId");
    await circles.removeMember(user.id, str(fd, "circleId"), memberId);
    refresh();
    if (memberId === user.id) redirect("/grona");
  });
}

// ——— Powiadomienia ———

export async function markAllReadAction(_: ActionState): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await notifications.markAllRead(user.id);
    refresh();
  });
}

export async function openNotificationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    await notifications.markRead(user.id, str(fd, "id"));
    refresh();
    redirect(safeNext(str(fd, "link") || "/powiadomienia"));
  });
}
