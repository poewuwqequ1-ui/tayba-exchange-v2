# Project memory

## Product intent & audience

- Production-grade Arabic (RTL) app, Vite + React, with end-user side and full admin panel («الإدارة») giving the admin complete control.
- Sections: wallet, invest, exchange (تبديل), support, verification (توثيق), حسابي (my account).
- Investment section has a real countdown timer (HH:MM:SS) with a 24h daily-claim button («استلام الربح متاح الآن» when ready); invested amounts cannot be withdrawn/returned by clients.
- حسابي shows client's name, phone, email, password.
- Verification is image-based: front/back ID photos plus a face photo holding the ID, uploaded via a bottom button; files persist on upload; on rejection the client can re-upload; on approval status shows «تم توثيق حسابك بنجاح».
- Referral system retained: support section shows a gift box icon with admin-editable message («هدية لكل دعوة ناجحة») and admin-set referral gift %; signup accepts optional referral code; gift auto-paid on admin approval of the referred client's first deposit; history logs «هدية دعوة» as its own transaction type.
- Deposit/withdrawal history shows status: «مكتملة» (green) on approval, «مرفوضة» (red) with admin's rejection reason shown to client («سبب الرفض: ...»).

## Brand personality & voice

- Arabic UI (RTL), direct plain tone; gift/referral messaging presented invitingly (gold gift icon).

## Visual design & UX direction

- Dedicated copy buttons for deposit links (USDT address, Shamcash number) and referral code — the only copyable elements for clients; visual "copied" affordance.
- App-wide copy/selection/right-click protection with `.copy-allowed`-style exemptions on those copy targets only.
- Wallet shows USDT balance, USD balance, total, account number (referral code removed from wallet page).
- Suspended clients show a red «موقوف» badge; admin toggles account status with block/play icon button.
- Admin panel is the data surface for approvals: verification requests display all three uploaded images; deposit/withdraw requests include a rejection-reason field (required on rejection).

## Decisions, constraints & rationale

- Copy protection applies to all clients except admin (role-based exemption); deposit-link and referral buttons copy via button, not raw selection.
- Fees (exchange, deposit, withdrawal, invest profit, referral gift %) and gift message read from admin settings, not hardcoded — applied live app-wide.
- Admin can: toggle client accounts on/off, full balance control (USDT/USD via whitelisted 'adjust' DB function auto-logged as «تعديل إداري»), full investment control, edit deposit/withdrawal/exchange/referral rates, and edit client data (name, phone, email, password) with uniqueness validation on phone/email.
- Verification flow stores face-with-ID photo plus ID front/back instead of selfie video; rejection requires a reason and allows re-upload.
- Admin rejection of deposits/withdrawals requires a mandatory note; it surfaces in the client's transaction history.
- Fixed DB issue preventing clients from saving their name in حسابي.
- Accepted limitation: copy protection blocks in-app copying only, not screenshots (communicated to user).
- Bug fixes applied without altering existing behavior («صحح الأخطاء بدون تغيير»).
- Per `.bolt/prompt`: no extra UI/icon packages unless requested; Lucide icons; `@/` path alias; Tailwind + React hooks; beautiful, non-cookie-cutter, production-ready output.

## Open questions & assumptions

- Assumed daily-claim timer resets per 24h and depends on an active investment; exact claim amount source (fixed vs admin-controlled) to confirm if ambiguous.
- Confirm no residual referral UI remains on the wallet page (previously cleaned).