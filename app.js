(async () => {
  const config = window.RIADION_CONFIG || {};
  const STORAGE = {
    volunteers: "riadion_volunteers",
    posts: "riadion_posts",
    session: "riadion_admin_session"
  };

  let supabase = null;
  if (config.supabaseUrl && config.supabaseAnonKey) {
    try {
      supabase = window.supabase?.createClient(config.supabaseUrl, config.supabaseAnonKey);
    } catch (error) {
      console.warn("Supabase initialization failed", error);
    }
  }

  const readLocal = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; }
    catch { return fallback; }
  };
  const writeLocal = (key, value) => localStorage.setItem(key, JSON.stringify(value));

  async function getVolunteers() {
    if (supabase) {
      const { data, error } = await supabase.from("volunteers").select("*").order("created_at", { ascending: false });
      if (!error) return data || [];
    }
    return readLocal(STORAGE.volunteers, []);
  }

  async function getPosts() {
    if (supabase) {
      const { data, error } = await supabase.from("posts").select("*").eq("published", true).order("created_at", { ascending: false });
      if (!error) return data || [];
    }
    return readLocal(STORAGE.posts, []).filter(post => post.published);
  }

  async function renderPosts() {
    const grid = document.getElementById("activityGrid");
    const posts = await getPosts();
    if (!posts.length) {
      grid.innerHTML = `<article class="activity-card empty-card"><div class="empty-icon">+</div><h3>قريبًا مبادراتنا الجديدة</h3><p>ستظهر هنا الصور والتقارير التي تنشرها إدارة الفريق.</p></article>`;
      return;
    }
    grid.innerHTML = posts.map(post => {
      const media = (post.media_urls || []).map(url => {
        const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(url);
        return isVideo ? `<video src="${url}" controls></video>` : `<img src="${url}" alt="${escapeHtml(post.title)}" />`;
      }).join("");
      return `<article class="activity-card media-card">${media || ""}<div class="activity-card-body"><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.description)}</p></div></article>`;
    }).join("");
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
  }

  async function renderAdminTable() {
    const tbody = document.getElementById("volunteersTable");
    const volunteers = await getVolunteers();
    if (!volunteers.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#7b8880">لا توجد طلبات حتى الآن</td></tr>`;
      return;
    }
    tbody.innerHTML = volunteers.map(item => `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.phone)}</td>
        <td>${escapeHtml(item.city)}</td>
        <td>${escapeHtml(item.interest)}</td>
        <td><span class="status ${escapeHtml(item.status)}">${statusLabel(item.status)}</span></td>
        <td>
          ${item.status !== "approved" ? `<button class="action-button approve" data-action="approved" data-id="${item.id}" type="button">اعتماد</button>` : ""}
          ${item.status !== "rejected" ? `<button class="action-button reject" data-action="rejected" data-id="${item.id}" type="button">رفض</button>` : ""}
        </td>
      </tr>`).join("");
  }

  function statusLabel(status) {
    return { pending:"قيد المراجعة", approved:"معتمد", rejected:"مرفوض" }[status] || "قيد المراجعة";
  }

  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("volunteerForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.getElementById("volunteerStatus");
    const data = Object.fromEntries(new FormData(form).entries());
    data.status = "pending";
    data.created_at = new Date().toISOString();
    data.id = data.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    status.textContent = "جارٍ إرسال الطلب...";

    if (supabase) {
      const { error } = await supabase.from("volunteers").insert(data);
      if (error) { status.textContent = "تعذر إرسال الطلب. حاول مرة أخرى."; return; }
    } else {
      const volunteers = readLocal(STORAGE.volunteers, []);
      volunteers.unshift(data);
      writeLocal(STORAGE.volunteers, volunteers);
    }
    form.reset();
    status.textContent = "تم إرسال طلبك بنجاح، وسيتم مراجعته من الإدارة.";
  });

  const loginModal = document.getElementById("loginModal");
  const adminModal = document.getElementById("adminModal");
  document.querySelectorAll("#openAdmin,#openAdminFooter").forEach(button => button.addEventListener("click", async () => {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session) openAdmin();
      else loginModal.showModal();
    } else if (sessionStorage.getItem(STORAGE.session) === "yes") openAdmin();
    else loginModal.showModal();
  }));
  document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));

  document.getElementById("loginForm").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.getElementById("loginStatus");
    const data = Object.fromEntries(new FormData(form).entries());
    if (supabase) {
      const email = data.email || config.supabaseAdminEmail;
      if (!email) { status.textContent = "أدخل بريد حساب مدير Supabase."; return; }
      const { error } = await supabase.auth.signInWithPassword({ email, password: data.password });
      if (error) { status.textContent = "بيانات الدخول غير صحيحة."; return; }
    } else if (data.password !== config.demoAdminPassword) {
      status.textContent = "كلمة المرور غير صحيحة.";
      return;
    } else {
      sessionStorage.setItem(STORAGE.session, "yes");
    }
    loginModal.close();
    form.reset();
    openAdmin();
  };

  function openAdmin() {
    adminModal.showModal();
    renderAdminTable();
  }

  document.getElementById("logoutAdmin").addEventListener("click", async () => {
    if (supabase) await supabase.auth.signOut();
    sessionStorage.removeItem(STORAGE.session);
    adminModal.close();
  });

  document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach(tab => tab.classList.remove("active"));
    document.querySelectorAll(".admin-panel").forEach(panel => panel.classList.remove("active"));
    button.classList.add("active");
    document.getElementById(button.dataset.tab === "volunteers" ? "volunteersPanel" : "publishPanel").classList.add("active");
  }));

  document.getElementById("volunteersTable").addEventListener("click", async event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const status = button.dataset.action;
    if (supabase) {
      await supabase.from("volunteers").update({ status }).eq("id", button.dataset.id);
    } else {
      const volunteers = readLocal(STORAGE.volunteers, []);
      const item = volunteers.find(volunteer => String(volunteer.id) === button.dataset.id);
      if (item) item.status = status;
      writeLocal(STORAGE.volunteers, volunteers);
    }
    renderAdminTable();
  });

  document.getElementById("publishForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.getElementById("publishStatus");
    const formData = new FormData(form);
    const post = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      title: formData.get("title"),
      description: formData.get("description"),
      published: true,
      created_at: new Date().toISOString(),
      media_urls: []
    };
    status.textContent = "جارٍ رفع المبادرة...";
    const files = form.querySelector('[name="media"]').files;

    if (supabase) {
      for (const file of files) {
        const path = `${post.id}/${Date.now()}-${file.name}`;
        const { error: uploadError } = await supabase.storage.from("activity-media").upload(path, file, { cacheControl:"3600", upsert:false });
        if (uploadError) { status.textContent = "تعذر رفع أحد الملفات."; return; }
        const { data } = supabase.storage.from("activity-media").getPublicUrl(path);
        if (data?.publicUrl) post.media_urls.push(data.publicUrl);
      }
      const { error } = await supabase.from("posts").insert(post);
      if (error) { status.textContent = "تعذر نشر المبادرة."; return; }
    } else {
      for (const file of files) {
        if (file.size > 2 * 1024 * 1024) { status.textContent = "النسخة التجريبية تدعم ملفات حتى 2 ميجابايت."; return; }
        post.media_urls.push(await fileToDataUrl(file));
      }
      const posts = readLocal(STORAGE.posts, []);
      posts.unshift(post);
      writeLocal(STORAGE.posts, posts);
    }
    form.reset();
    status.textContent = "تم نشر المبادرة في الصفحة الرئيسية.";
    renderPosts();
  });

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function updateApprovedCount() {
    const volunteers = await getVolunteers();
    const approved = volunteers.filter(item => item.status === "approved").length;
    document.getElementById("approvedCount").textContent = `+${approved}`;
  }

  renderPosts();
  updateApprovedCount();
  if (!supabase) document.documentElement.dataset.mode = "demo";
})();
