const API_URL = process.env.API_URL || "http://localhost:5000/api";
const PASSWORD = "Password123!";
const MEMBER_EMAILS = [
  "bao.member@gmail.com",
  ...Array.from({ length: 26 }, (_, i) => `member${i + 5}@gmail.com`),
];

interface ApiResult<T> {
  success: boolean;
  message?: string;
  code?: string;
  data: T;
}

interface MemberSession {
  email: string;
  fullName: string;
  token: string;
  membershipId: number;
}

async function loginMember(email: string): Promise<MemberSession | null> {
  const loginRes = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!loginRes.ok) {
    return null;
  }
  const loginJson = (await loginRes.json()) as ApiResult<{
    token: string;
    user: { fullName: string };
  }>;

  const memRes = await fetch(
    `${API_URL}/packages-memberships/my-memberships?activeOnly=true&packageType=PT_1on1`,
    {
      headers: { Authorization: `Bearer ${loginJson.data.token}` },
    }
  );
  if (!memRes.ok) {
    return null;
  }
  const memJson = (await memRes.json()) as ApiResult<
    Array<{ membershipId: number }>
  >;
  if (!memJson.data.length) {
    return null;
  }

  return {
    email,
    fullName: loginJson.data.user.fullName,
    token: loginJson.data.token,
    membershipId: memJson.data[0].membershipId,
  };
}

function getFutureDateIso(daysAhead: number, hour: string): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}T${hour}:00+07:00`;
}

async function main() {
  console.log("=== STRESS TEST: CHONG DAT TRUNG LICH PT 1-1 (RACE CONDITION) ===");
  console.log(`API_URL: ${API_URL}`);

  const sessions = (
    await Promise.all(MEMBER_EMAILS.map((email) => loginMember(email)))
  ).filter((s): s is MemberSession => s !== null);

  if (sessions.length < 2) {
    throw new Error(
      `Không đủ tài khoản hội viên có thẻ PT_1on1 Active (${sessions.length}). Hãy chạy npm run seed:reset trong backend/!`
    );
  }

  const ptId = 1;
  const startTime = getFutureDateIso(15, "11:00");
  const endTime = getFutureDateIso(15, "12:00");

  console.log(
    `Bắn đồng thời ${sessions.length} request đặt PT #${ptId} khung giờ [${startTime} -> ${endTime}]...`
  );

  const startedAt = Date.now();
  const responses = await Promise.all(
    sessions.map(async (session) => {
      const res = await fetch(`${API_URL}/pt-bookings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          membershipId: session.membershipId,
          ptId,
          startTime,
          endTime,
        }),
      });
      const body = (await res.json()) as ApiResult<{ id?: number }>;
      return {
        status: res.status,
        session,
        body,
      };
    })
  );
  const durationMs = Date.now() - startedAt;

  const created = responses.filter((r) => r.status === 201);
  const conflicts = responses.filter((r) => r.status === 409);
  const serverErrors = responses.filter((r) => r.status >= 500);
  const others = responses.filter(
    (r) => r.status !== 201 && r.status !== 409 && r.status < 500
  );

  console.log("\n--- KẾT QUẢ ---");
  console.log(`Tổng số request đồng thời : ${responses.length}`);
  console.log(`Thời gian hoàn tất        : ${durationMs} ms`);
  console.log(`Thành công (201 Created)  : ${created.length} (kỳ vọng: 1)`);
  console.log(
    `Bị chặn (409 Conflict)    : ${conflicts.length} (kỳ vọng: ${responses.length - 1})`
  );
  console.log(`Lỗi server (5xx)          : ${serverErrors.length} (kỳ vọng: 0)`);
  if (others.length > 0) {
    console.log(`Mã lỗi khác               : ${others.length}`, others[0].body);
  }
  if (created[0]) {
    console.log(
      `Người đặt thành công      : ${created[0].session.fullName} (booking #${created[0].body.data?.id})`
    );
  }
  if (conflicts[0]) {
    console.log(
      `Mẫu phản hồi 409          : [${conflicts[0].body.code}] ${conflicts[0].body.message}`
    );
  }

  // Dọn dẹp: hủy booking test để có thể chạy lại nhiều lần
  if (created[0]?.body.data?.id) {
    const cancelRes = await fetch(
      `${API_URL}/pt-bookings/${created[0].body.data.id}/cancel`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${created[0].session.token}` },
      }
    );
    console.log(
      `Dọn dẹp booking test      : ${cancelRes.ok ? "Đã hủy slot tạm" : "Lỗi hủy"}`
    );
  }

  const passed =
    created.length === 1 &&
    conflicts.length === responses.length - 1 &&
    serverErrors.length === 0;

  console.log(
    passed
      ? "\n=> PASS 100%: Không xảy ra Race Condition / Double Booking!"
      : "\n=> FAIL: Phát hiện kết quả bất thường!"
  );
  process.exitCode = passed ? 0 : 1;
}

main().catch((err) => {
  console.error("[Stress Test Error]", err);
  process.exitCode = 1;
});
