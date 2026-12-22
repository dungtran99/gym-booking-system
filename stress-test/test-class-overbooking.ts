const API_URL = process.env.API_URL || "http://localhost:5000/api";
const PASSWORD = "Password123!";
const MEMBER_EMAILS = [
  "bao.member@gmail.com",
  "anh.member@gmail.com",
  "huy.member@gmail.com",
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

async function loginAdmin(): Promise<string> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gymutt.vn", password: PASSWORD }),
  });
  if (!res.ok) {
    throw new Error("Không đăng nhập được tài khoản Admin.");
  }
  const json = (await res.json()) as ApiResult<{ token: string }>;
  return json.data.token;
}

async function loginMemberWithActiveCard(
  email: string
): Promise<MemberSession | null> {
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
    `${API_URL}/packages-memberships/my-memberships?activeOnly=true&packageType=Monthly`,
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

function getFutureDateIso(daysAhead: number, hourNum: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(hourNum).padStart(2, "0");
  return `${y}-${m}-${day}T${h}:00:00+07:00`;
}

async function main() {
  console.log("=== STRESS TEST: CHONG VUOT SUC CHUA LOP HOC NHOM (OVERBOOKING) ===");
  console.log(`API_URL: ${API_URL}`);

  const adminToken = await loginAdmin();

  // Tạo 1 lớp test riêng max_capacity = 2 ở khung giờ trống (10..19 ngày tới, nằm trọn trong hạn thẻ 30 ngày)
  const dayOffset = 10 + Math.floor(Math.random() * 10);
  const startHour = 9 + Math.floor(Math.random() * 8);
  const startTime = getFutureDateIso(dayOffset, startHour);
  const endTime = getFutureDateIso(dayOffset, startHour + 1);

  const createRes = await fetch(`${API_URL}/gym-classes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      className: `[STRESS TEST] Yoga 1 chỗ cuối (${dayOffset}d-${startHour}h)`,
      instructorId: 2,
      maxCapacity: 2,
      startTime,
      endTime,
    }),
  });
  const createJson = (await createRes.json()) as ApiResult<{ id: number }>;
  if (!createRes.ok) {
    throw new Error(`Không tạo được lớp test: ${createJson.message}`);
  }
  const classId = createJson.data.id;
  console.log(`Đã tạo lớp test #${classId} (max_capacity = 2, giờ ${startTime})`);

  const sessions = (
    await Promise.all(
      MEMBER_EMAILS.map((email) => loginMemberWithActiveCard(email))
    )
  ).filter((s): s is MemberSession => s !== null);

  if (sessions.length < 3) {
    throw new Error("Không đủ hội viên có thẻ Active để chạy stress test.");
  }

  // Cho hội viên đầu tiên chiếm chỗ 1/2 -> CHỈ CÒN ĐÚNG 1 CHỖ CUỐI
  const firstHolder = sessions[0];
  const racers = sessions.slice(1);

  const preRes = await fetch(`${API_URL}/gym-classes/${classId}/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${firstHolder.token}`,
    },
    body: JSON.stringify({ membershipId: firstHolder.membershipId }),
  });
  if (!preRes.ok) {
    throw new Error("Không thể giữ chỗ 1/2 trước khi bắn tải.");
  }

  console.log(
    `Đã giữ chỗ 1/2 (${firstHolder.fullName}). Bắn đồng thời ${racers.length} request tranh chỗ cuối 2/2...`
  );

  const startedAt = Date.now();
  const responses = await Promise.all(
    racers.map(async (session) => {
      const res = await fetch(`${API_URL}/gym-classes/${classId}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ membershipId: session.membershipId }),
      });
      const body = (await res.json()) as ApiResult<{ registrationId?: number }>;
      return { status: res.status, session, body };
    })
  );
  const durationMs = Date.now() - startedAt;

  const created = responses.filter((r) => r.status === 201);
  const conflicts = responses.filter((r) => r.status === 409);
  const serverErrors = responses.filter((r) => r.status >= 500);
  const others = responses.filter(
    (r) => r.status !== 201 && r.status !== 409 && r.status < 500
  );

  // Kiểm chứng trực tiếp sĩ số lớp từ SQL View v_class_fill_rate
  const detailRes = await fetch(`${API_URL}/gym-classes/${classId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const detailJson = (await detailRes.json()) as ApiResult<{
    enrolledCount: number;
    maxCapacity: number;
    remainingSlots: number;
  }>;

  console.log("\n--- KẾT QUẢ ---");
  console.log(`Tổng request tranh chỗ cuối : ${responses.length}`);
  console.log(`Thời gian hoàn tất          : ${durationMs} ms`);
  console.log(`Thành công (201 Created)    : ${created.length} (kỳ vọng: 1)`);
  console.log(
    `Bị chặn (409 Conflict)      : ${conflicts.length} (kỳ vọng: ${responses.length - 1})`
  );
  console.log(`Lỗi server (5xx)            : ${serverErrors.length} (kỳ vọng: 0)`);
  if (others.length > 0) {
    console.log(`Mã lỗi khác                 : ${others.length}`, others[0].body);
  }
  console.log(
    `Sĩ số thực tế (View)        : ${detailJson.data.enrolledCount}/${detailJson.data.maxCapacity} (còn ${detailJson.data.remainingSlots} chỗ)`
  );
  if (created[0]) {
    console.log(
      `Người giành suất cuối        : ${created[0].session.fullName}`
    );
  }
  if (conflicts[0]) {
    console.log(
      `Mẫu phản hồi 409            : [${conflicts[0].body.code}] ${conflicts[0].body.message}`
    );
  }

  const passed =
    created.length === 1 &&
    conflicts.length === responses.length - 1 &&
    serverErrors.length === 0 &&
    detailJson.data.enrolledCount === 2 &&
    detailJson.data.remainingSlots === 0;

  console.log(
    passed
      ? "\n=> PASS 100%: Stored Function fn_register_gym_class chặn Overbooking tuyệt đối!"
      : "\n=> FAIL: Phát hiện kết quả bất thường!"
  );
  process.exitCode = passed ? 0 : 1;
}

main().catch((err) => {
  console.error("[Stress Test Error]", err);
  process.exitCode = 1;
});
