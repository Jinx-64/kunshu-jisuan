const SUPABASE_URL = "https://jerafiyuxohyzkknctul.supabase.co";
const SUPABASE_KEY = "sb_publishable_mm2WiRVW1qi2gyzbVef9wQ_6mda6BEM";

const PHASES = [
  ["front", "花前"],
  ["after", "花后"],
  ["none", "不分"],
];

const PHASE_LABEL = {
  front: "花前",
  after: "花后",
  none: "不分",
};

let state = {
  adminAccounts: [],
  grains: [],
  roles: [],
  rules: [],
  submissions: [],
  submissionItems: [],
};

let view = "home";
let adminPage = "roles";
let adminAuthed = sessionStorage.getItem("bundle-admin") === "yes";
let loading = true;
let toastTimer = null;

const app = document.querySelector("#app");

const db = {
  async request(table, options = {}) {
    const { query = "", method = "GET", body, prefer } = options;
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}${query}`, {
      method,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `${table} ${method} failed`);
    }
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  },
  select(table, query = "?select=*") {
    return this.request(table, { query });
  },
  insert(table, body) {
    return this.request(table, { method: "POST", body, prefer: "return=representation" });
  },
  update(table, id, body) {
    return this.request(table, {
      method: "PATCH",
      query: `?id=eq.${encodeURIComponent(id)}`,
      body,
      prefer: "return=representation",
    });
  },
  remove(table, id) {
    return this.request(table, { method: "DELETE", query: `?id=eq.${encodeURIComponent(id)}` });
  },
};

async function boot() {
  try {
    await loadAll();
  } catch (error) {
    app.innerHTML = `
      <main class="choice-screen">
        <section class="panel login-box">
          <div class="panel-head"><h3>连接 Supabase 失败</h3></div>
          <div class="panel-body">
            <p class="subtle">${escapeHtml(error.message)}</p>
            <button class="primary" id="retryBoot">重试</button>
          </div>
        </section>
      </main>
    `;
    app.querySelector("#retryBoot").addEventListener("click", boot);
    return;
  }
  loading = false;
  render();
}

async function loadAll(options = {}) {
  const { silent = false } = options;
  loading = true;
  if (!silent) renderLoading();
  const [adminAccounts, grains, roles, rules, submissions, submissionItems] = await Promise.all([
    db.select("admin_accounts", "?select=*&order=username.asc"),
    db.select("grains", "?select=*&order=created_at.asc"),
    db.select("roles", "?select=*&order=created_at.asc"),
    db.select("bundle_rules", "?select=*&order=created_at.asc"),
    db.select("member_submissions", "?select=*&order=created_at.desc"),
    db.select("submission_role_items", "?select=*&order=created_at.asc"),
  ]);
  state = { adminAccounts, grains, roles, rules, submissions, submissionItems };
}

function renderLoading() {
  app.innerHTML = `
    <main class="choice-screen">
      <section class="choice-wrap">
        <div class="choice-title">
          <h1>捆数计算</h1>
          <p>正在连接 Supabase...</p>
        </div>
      </section>
    </main>
  `;
}

function notify(message) {
  const old = document.querySelector(".toast");
  if (old) old.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2400);
}

async function runAction(action, message = "已保存") {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  try {
    await action();
    await loadAll({ silent: true });
    loading = false;
    render();
    window.scrollTo(scrollX, scrollY);
    notify(message);
  } catch (error) {
    loading = false;
    render();
    window.scrollTo(scrollX, scrollY);
    notify(`操作失败：${shortError(error)}`);
  }
}

function render() {
  if (loading) return renderLoading();
  if (view === "home") return renderHome();
  if (view === "admin") return adminAuthed ? renderAdmin() : renderLogin();
  renderMember();
}

function renderHome() {
  app.innerHTML = `
    <main class="choice-screen">
      <section class="choice-wrap">
        <div class="choice-title">
          <h1>捆数计算</h1>
        </div>
        <div class="role-cards">
          <button class="role-card" data-go="member"><strong>团员</strong></button>
          <button class="role-card" data-go="admin"><strong>管理员</strong></button>
        </div>
      </section>
    </main>
  `;
  app.querySelectorAll("[data-go]").forEach((btn) => {
    btn.addEventListener("click", () => {
      view = btn.dataset.go;
      render();
    });
  });
}

function renderLogin() {
  app.innerHTML = `
    <main class="choice-screen">
      <section class="panel login-box">
        <div class="panel-head">
          <h3>管理员登录</h3>
          <button class="ghost" data-home>返回</button>
        </div>
        <form class="panel-body" id="loginForm">
          <label>账号<input name="user" autocomplete="username" required /></label>
          <label>密码<input name="pass" type="password" autocomplete="current-password" required /></label>
          <button class="primary" type="submit">登录</button>
        </form>
      </section>
    </main>
  `;
  app.querySelector("[data-home]").addEventListener("click", () => {
    view = "home";
    render();
  });
  app.querySelector("#loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const ok = state.adminAccounts.some((item) => item.username === data.user.trim() && item.password === data.pass.trim());
    if (!ok) return notify("账号或密码不正确");
    adminAuthed = true;
    sessionStorage.setItem("bundle-admin", "yes");
    render();
  });
}

function shell(title, subtitle, nav, content) {
  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <div class="mark">捆</div>
          <div>
            <h1>捆数计算</h1>
            <p>${subtitle}</p>
          </div>
        </div>
        <div class="actions">
          <button class="ghost" data-refresh>刷新</button>
          <button class="ghost" data-home>首页</button>
          ${view === "admin" ? '<button class="ghost" data-logout>退出</button>' : ""}
        </div>
      </header>
      <div class="workspace">
        <aside class="sidebar">${nav}</aside>
        <main class="main">
          <div class="page-head">
            <div>
              <h2>${title}</h2>
              <p>${subtitle}</p>
            </div>
          </div>
          ${content}
        </main>
      </div>
    </div>
  `;
  app.querySelector("[data-refresh]").addEventListener("click", () => runAction(async () => {}, "已刷新"));
  app.querySelector("[data-home]").addEventListener("click", () => {
    view = "home";
    render();
  });
  const logout = app.querySelector("[data-logout]");
  if (logout) {
    logout.addEventListener("click", () => {
      adminAuthed = false;
      sessionStorage.removeItem("bundle-admin");
      render();
    });
  }
}

function renderAdmin() {
  const nav = [
    ["roles", "谷名角色"],
    ["rules", "捆序设置"],
    ["review", "数据确认"],
  ]
    .map((item) => `<button class="nav-btn ${adminPage === item[0] ? "active" : ""}" data-admin-page="${item[0]}">${item[1]}</button>`)
    .join("");
  const titleMap = { roles: "谷名角色", rules: "捆序和捆数设置", review: "团员数据确认" };
  const content = adminPage === "roles" ? rolesPage() : adminPage === "rules" ? rulesPage() : reviewPage();
  shell(titleMap[adminPage], "管理员界面", nav, content);
  app.querySelectorAll("[data-admin-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminPage = btn.dataset.adminPage;
      render();
    });
  });
  bindAdminPage();
}

function rolesPage() {
  const grainOptions = state.grains.map((grain) => `<option value="${grain.id}">${escapeHtml(grain.name)}</option>`).join("");
  return `
    <section class="grid two">
      <div class="panel">
        <div class="panel-head"><h3>添加谷名</h3></div>
        <form class="panel-body" id="grainForm">
          <label>谷名<input name="name" required /></label>
          <button class="primary" type="submit">添加谷名</button>
        </form>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>添加角色</h3></div>
        <form class="panel-body" id="roleForm">
          <label>谷名<select name="grainId" required>${grainOptions}</select></label>
          <label>角色名<input name="name" required placeholder="例如：泉" /></label>
          <label class="checkbox-line"><input name="sync" type="checkbox" checked /> 同步花前花后</label>
          <button class="primary" type="submit">添加角色</button>
        </form>
      </div>
    </section>
    <section class="panel" style="margin-top:16px">
      <div class="panel-head"><h3>已录入信息</h3></div>
      <div class="panel-body" id="roleTablesContainer">${roleTables()}</div>
    </section>
  `;
}

function roleTables() {
  if (!state.grains.length) return `<div class="empty">暂无谷名</div>`;
  return state.grains
    .map((grain) => {
      const rows = rolesForGrain(grain.id)
        .map(
          (role) => `
          <tr>
            <td>${escapeHtml(role.name)}</td>
            <td><span class="pill">${phaseLabel(role.phase)}</span></td>
            <td class="actions">
              <button data-edit-role="${role.id}">更改</button>
              <button class="danger" data-delete-role="${role.id}">删除</button>
            </td>
          </tr>`
        )
        .join("");
      return `
        <div class="panel">
          <div class="panel-head">
            <h3>${escapeHtml(grain.name)}</h3>
            <div class="actions">
              <button data-edit-grain="${grain.id}">更改谷名</button>
              <button class="danger" data-delete-grain-roles="${grain.id}">批量删除角色</button>
              <button class="danger" data-delete-grain="${grain.id}">删除谷名</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>角色</th><th>花前/花后</th><th>操作</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="3">暂无角色</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
    })
    .join("");
}

function refreshRoleTables() {
  const container = app.querySelector("#roleTablesContainer");
  if (container) container.innerHTML = roleTables();
  bindRoleTableActions();
}

function rulesPage() {
  const grainOptions = state.grains.map((grain) => `<option value="${grain.id}">${escapeHtml(grain.name)}</option>`).join("");
  const rows = rulesRows();
  return `
    <section class="panel">
      <div class="panel-head"><h3>新增捆序规则</h3></div>
      <form class="panel-body" id="ruleForm">
        <div class="grid three">
          <label>谷名<select name="grainId" required>${grainOptions}</select></label>
          <label>分类<select name="phase">${PHASES.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
          <div>
            <label>角色</label>
            <div id="ruleRoleChoices" class="check-grid"></div>
          </div>
        </div>
        <div id="roleRuleSettings"></div>
        <div class="actions"><button class="primary" type="submit">保存规则</button></div>
      </form>
    </section>
    <section class="panel" style="margin-top:16px">
      <div class="panel-head"><h3>已设置规则</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>谷名</th><th>角色</th><th>分类</th><th>正常</th><th>有效</th><th>躺吃</th><th>操作</th></tr></thead>
          <tbody id="rulesTableBody">${rows || '<tr><td colspan="7">暂无规则</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}

function rulesRows() {
  return state.rules
    .map((rule) => {
      const grain = getGrain(rule.grain_id);
      const role = findRole(rule.role_id);
      return `
        <tr>
          <td>${escapeHtml(grain?.name || "已删除谷名")}</td>
          <td>${escapeHtml(role ? roleDisplayName(role) : "已删除角色")}</td>
          <td><span class="pill">${phaseLabel(rule.phase)}</span></td>
          <td>正常 ${rule.normal_qty} 捆 ${rule.normal_bundle}</td>
          <td>有效 ${rule.valid_qty} 解 ${rule.valid_deduct}</td>
          <td>躺吃 ${rule.lie_qty} 捆 ${rule.lie_bundle}</td>
          <td><button class="danger" data-delete-rule="${rule.id}">删除</button></td>
        </tr>
      `;
    })
    .join("");
}

function refreshRulesTable() {
  const body = app.querySelector("#rulesTableBody");
  if (!body) return;
  body.innerHTML = rulesRows() || '<tr><td colspan="7">暂无规则</td></tr>';
  bindRuleTableActions();
}

function bindRuleTableActions() {
  app.querySelectorAll("[data-delete-rule]").forEach((btn) => {
    btn.addEventListener("click", () => deleteRule(btn.dataset.deleteRule));
  });
}

async function deleteRule(id) {
  try {
    await db.remove("bundle_rules", id);
    state.rules = state.rules.filter((rule) => rule.id !== id);
    refreshRulesTable();
    notify("规则已删除");
  } catch (error) {
    notify(`操作失败：${shortError(error)}`);
  }
}

function reviewPage() {
  const rows = state.submissions
    .map((item) => {
      const finalBundles = item.manual_bundles !== null && item.manual_bundles !== undefined ? Number(item.manual_bundles) : item.estimated_bundles;
      return `
        <tr>
          <td>${escapeHtml(item.cn)}</td>
          <td>${escapeHtml(getGrain(item.grain_id)?.name || "已删除谷名")}</td>
          <td>${escapeHtml(roleSummary(item.id))}</td>
          <td>${item.estimated_bundles}</td>
          <td><span class="pill ${item.confirmed ? "ok" : "warn"}">${item.confirmed ? "是" : "否"}</span></td>
          <td><input data-manual="${item.id}" type="number" min="0" value="${item.manual_bundles ?? ""}" placeholder="${finalBundles}" /></td>
          <td class="actions">
            <button data-confirm="${item.id}">确认</button>
            <button data-unconfirm="${item.id}">取消</button>
            <button class="danger" data-delete-submission="${item.id}">删除</button>
          </td>
        </tr>
      `;
    })
    .join("");
  return `
    <section class="panel">
      <div class="panel-head">
        <h3>团员数据</h3>
        <button class="primary" data-export>导出表格</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>CN</th><th>谷名</th><th>所吃角色及数量</th><th>自动捆数</th><th>是否确认</th><th>手动调整</th><th>操作</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7">暂无团员数据</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}

function bindAdminPage() {
  const grainForm = app.querySelector("#grainForm");
  if (grainForm) {
    grainForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = new FormData(grainForm).get("name").trim();
      if (!name) return;
      runAction(() => db.insert("grains", { name }), "已添加谷名");
    });
  }

  const roleForm = app.querySelector("#roleForm");
  if (roleForm) {
    roleForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(roleForm);
      const grainId = data.get("grainId");
      const name = data.get("name").trim();
      const phases = data.get("sync") === "on" ? ["front", "after"] : ["none"];
      if (!grainId || !name) return;
      const button = roleForm.querySelector('button[type="submit"]');
      try {
        if (button) button.disabled = true;
        const inserted = await db.insert("roles", phases.map((phase) => ({ grain_id: grainId, name, phase })));
        state.roles = [...state.roles, ...(inserted || [])];
        roleForm.name.value = "";
        refreshRoleTables();
        notify("已添加角色");
      } catch (error) {
        notify(`操作失败：${shortError(error)}`);
      } finally {
        if (button) button.disabled = false;
      }
    });
  }

  const ruleForm = app.querySelector("#ruleForm");
  if (ruleForm) {
    fillRuleRoles();
    ruleForm.grainId.addEventListener("change", fillRuleRoles);
    ruleForm.phase.addEventListener("change", fillRuleRoles);
    ruleForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(ruleForm);
      const roleIds = checkedValues(ruleForm, "roleIds");
      if (!roleIds.length) return notify("请选择角色");
      const button = ruleForm.querySelector('button[type="submit"]');
      try {
        if (button) button.disabled = true;
        for (const roleId of roleIds) {
          const old = findExistingRoleRule(data.get("grainId"), data.get("phase"), roleId);
          if (old) await db.remove("bundle_rules", old.id);
        }
        const inserted = await db.insert(
          "bundle_rules",
          roleIds.map((roleId) => ({
            grain_id: data.get("grainId"),
            role_id: roleId,
            phase: data.get("phase"),
            normal_qty: numberValue(data.get(`normalQty:${roleId}`), 1),
            normal_bundle: numberValue(data.get(`normalBundle:${roleId}`), 1),
            valid_qty: numberValue(data.get(`validQty:${roleId}`), 1),
            valid_deduct: numberValue(data.get(`validDeduct:${roleId}`), 1),
            lie_qty: numberValue(data.get(`lieQty:${roleId}`), 1),
            lie_bundle: numberValue(data.get(`lieBundle:${roleId}`), 2),
          }))
        );
        state.rules = state.rules.filter((rule) => !(rule.grain_id === data.get("grainId") && rule.phase === data.get("phase") && roleIds.includes(rule.role_id)));
        state.rules = [...state.rules, ...(inserted || [])];
        refreshRulesTable();
        notify("规则已保存");
      } catch (error) {
        notify(`操作失败：${shortError(error)}`);
      } finally {
        if (button) button.disabled = false;
      }
    });
  }

  app.querySelectorAll("[data-edit-grain]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grain = getGrain(btn.dataset.editGrain);
      const name = prompt("谷名", grain?.name || "");
      if (!name) return;
      runAction(() => db.update("grains", btn.dataset.editGrain, { name: name.trim(), updated_at: new Date().toISOString() }), "谷名已更新");
    });
  });
  app.querySelectorAll("[data-edit-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const role = findRole(btn.dataset.editRole);
      const name = prompt("角色名", role?.name || "");
      if (!name) return;
      runAction(() => db.update("roles", btn.dataset.editRole, { name: name.trim(), updated_at: new Date().toISOString() }), "角色已更新");
    });
  });
  app.querySelectorAll("[data-delete-role]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.remove("roles", btn.dataset.deleteRole), "角色已删除"));
  });
  app.querySelectorAll("[data-delete-grain-roles]").forEach((btn) => {
    btn.addEventListener("click", () =>
      runAction(async () => {
        for (const role of rolesForGrain(btn.dataset.deleteGrainRoles)) await db.remove("roles", role.id);
      }, "角色已批量删除")
    );
  });
  app.querySelectorAll("[data-delete-grain]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.remove("grains", btn.dataset.deleteGrain), "谷名已删除"));
  });
  app.querySelectorAll("[data-delete-rule]").forEach((btn) => {
    btn.addEventListener("click", () => deleteRule(btn.dataset.deleteRule));
  });
  app.querySelectorAll("[data-confirm]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.update("member_submissions", btn.dataset.confirm, { confirmed: true }), "已确认"));
  });
  app.querySelectorAll("[data-unconfirm]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.update("member_submissions", btn.dataset.unconfirm, { confirmed: false }), "已取消确认"));
  });
  app.querySelectorAll("[data-delete-submission]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.remove("member_submissions", btn.dataset.deleteSubmission), "提交已删除"));
  });
  app.querySelectorAll("[data-manual]").forEach((input) => {
    input.addEventListener("change", () => {
      const value = input.value === "" ? null : numberValue(input.value, 0);
      runAction(() => db.update("member_submissions", input.dataset.manual, { manual_bundles: value }), "手动捆数已保存");
    });
  });
  const exportBtn = app.querySelector("[data-export]");
  if (exportBtn) exportBtn.addEventListener("click", exportCsv);
}

function bindRoleTableActions() {
  app.querySelectorAll("[data-edit-grain]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grain = getGrain(btn.dataset.editGrain);
      const name = prompt("谷名", grain?.name || "");
      if (!name) return;
      runAction(() => db.update("grains", btn.dataset.editGrain, { name: name.trim(), updated_at: new Date().toISOString() }), "谷名已更新");
    });
  });
  app.querySelectorAll("[data-edit-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const role = findRole(btn.dataset.editRole);
      const name = prompt("角色名", role?.name || "");
      if (!name) return;
      runAction(() => db.update("roles", btn.dataset.editRole, { name: name.trim(), updated_at: new Date().toISOString() }), "角色已更新");
    });
  });
  app.querySelectorAll("[data-delete-role]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.remove("roles", btn.dataset.deleteRole), "角色已删除"));
  });
  app.querySelectorAll("[data-delete-grain-roles]").forEach((btn) => {
    btn.addEventListener("click", () =>
      runAction(async () => {
        for (const role of rolesForGrain(btn.dataset.deleteGrainRoles)) await db.remove("roles", role.id);
      }, "角色已批量删除")
    );
  });
  app.querySelectorAll("[data-delete-grain]").forEach((btn) => {
    btn.addEventListener("click", () => runAction(() => db.remove("grains", btn.dataset.deleteGrain), "谷名已删除"));
  });
}

function fillRuleRoles() {
  const form = app.querySelector("#ruleForm");
  if (!form) return;
  const phase = form.phase.value;
  const roles = rolesForGrain(form.grainId.value).filter((role) => role.phase === phase);
  const box = app.querySelector("#ruleRoleChoices");
  if (box) {
    box.innerHTML = roleCheckboxes("roleIds", roles);
    box.querySelectorAll('input[name="roleIds"]').forEach((input) => {
      input.addEventListener("change", renderRoleRuleSettings);
    });
  }
  renderRoleRuleSettings();
}

function renderRoleRuleSettings() {
  const form = app.querySelector("#ruleForm");
  const box = app.querySelector("#roleRuleSettings");
  if (!form || !box) return;
  const roleIds = checkedValues(form, "roleIds");
  if (!roleIds.length) {
    box.innerHTML = `<div class="empty">请选择一个或多个角色后分别设置规则</div>`;
    return;
  }
  box.innerHTML = `
    <div class="rule-shared-box">
      <div>
        <div class="subtle">已选角色</div>
        <div class="selected-role-list">
          ${roleIds
            .map(findRole)
            .filter(Boolean)
            .map((role) => `<span class="pill">${escapeHtml(roleDisplayName(role))}</span>`)
            .join("")}
        </div>
      </div>
      <div class="table-wrap">
        <table class="rule-table">
          <thead>
            <tr>
              <th>角色</th><th>正常数量</th><th>正常捆数</th><th>有效数量</th><th>有效解捆</th><th>躺吃数量</th><th>躺吃捆数</th>
            </tr>
          </thead>
          <tbody>
            ${roleIds
              .map((roleId) => {
                const role = findRole(roleId);
                const old = findExistingRoleRule(form.grainId.value, form.phase.value, roleId);
                return `
                  <tr>
                    <td>${escapeHtml(role ? roleDisplayName(role) : "已删除角色")}</td>
                    <td><input name="normalQty:${roleId}" type="number" min="0" value="${old?.normal_qty ?? 1}" /></td>
                    <td><input name="normalBundle:${roleId}" type="number" min="0" value="${old?.normal_bundle ?? 1}" /></td>
                    <td><input name="validQty:${roleId}" type="number" min="0" value="${old?.valid_qty ?? 1}" /></td>
                    <td><input name="validDeduct:${roleId}" type="number" min="0" value="${old?.valid_deduct ?? 1}" /></td>
                    <td><input name="lieQty:${roleId}" type="number" min="0" value="${old?.lie_qty ?? 1}" /></td>
                    <td><input name="lieBundle:${roleId}" type="number" min="0" value="${old?.lie_bundle ?? 2}" /></td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderMember() {
  const nav = `<button class="nav-btn active">团员填报</button>`;
  const grainOptions = state.grains.map((grain) => `<option value="${grain.id}">${escapeHtml(grain.name)}</option>`).join("");
  const content = `
    <section class="panel">
      <div class="panel-head"><h3>填写信息</h3></div>
      <form class="panel-body" id="memberForm">
        <div class="grid three">
          <label>谷名<select name="grainId" required>${grainOptions}</select></label>
          <label>CN<input name="cn" required placeholder="填写自己的 CN" /></label>
          <label>吃谷状态<select name="eatType"><option value="normal">未躺吃</option><option value="lie">躺吃</option></select></label>
        </div>
        <div class="grid two" id="phaseRolePanels">
          <div class="panel" id="frontRolePanel">
            <div class="panel-head"><h3>花前</h3></div>
            <div class="panel-body">
              <div>
                <label>角色</label>
                <div id="frontRoleChoices" class="check-grid"></div>
              </div>
              <div id="frontQtySettings" class="role-qty-settings"></div>
            </div>
          </div>
          <div class="panel" id="afterRolePanel">
            <div class="panel-head"><h3>花后</h3></div>
            <div class="panel-body">
              <div>
                <label>角色</label>
                <div id="afterRoleChoices" class="check-grid"></div>
              </div>
              <div id="afterQtySettings" class="role-qty-settings"></div>
            </div>
          </div>
        </div>
        <div class="panel" id="noneRolePanel">
          <div class="panel-head"><h3>普通角色</h3></div>
          <div class="panel-body">
            <div>
              <label>角色</label>
              <div id="noneRoleChoices" class="check-grid"></div>
            </div>
            <div id="noneQtySettings" class="role-qty-settings"></div>
          </div>
        </div>
        <div class="segmented" data-truck-mode>
          <button type="button" class="active" data-mode="invalid">无效推车</button>
          <button type="button" data-mode="valid">有效推车</button>
        </div>
        <input type="hidden" name="truckMode" value="invalid" />
        <div id="truckFields"></div>
        <div class="result-line">
          <span>预计捆数</span>
          <strong id="estimatedBundles">0</strong>
        </div>
        <button class="primary" type="submit">提交</button>
      </form>
    </section>
  `;
  shell("团员填报", "团员界面", nav, content);
  bindMemberPage();
}

function bindMemberPage() {
  const form = app.querySelector("#memberForm");
  const truckFields = app.querySelector("#truckFields");
  const estimate = app.querySelector("#estimatedBundles");

  function fillMemberRoles() {
    const grainId = form.grainId.value;
    const frontRoles = rolesForGrain(grainId).filter((role) => role.phase === "front");
    const afterRoles = rolesForGrain(grainId).filter((role) => role.phase === "after");
    const noneRoles = rolesForGrain(grainId).filter((role) => role.phase === "none");
    const frontBox = app.querySelector("#frontRoleChoices");
    const afterBox = app.querySelector("#afterRoleChoices");
    const noneBox = app.querySelector("#noneRoleChoices");
    const phasePanels = app.querySelector("#phaseRolePanels");
    const frontPanel = app.querySelector("#frontRolePanel");
    const afterPanel = app.querySelector("#afterRolePanel");
    const nonePanel = app.querySelector("#noneRolePanel");
    frontPanel.hidden = frontRoles.length === 0;
    afterPanel.hidden = afterRoles.length === 0;
    phasePanels.hidden = frontRoles.length === 0 && afterRoles.length === 0;
    nonePanel.hidden = noneRoles.length === 0;
    frontBox.innerHTML = roleCheckboxes("frontRoleIds", frontRoles);
    afterBox.innerHTML = roleCheckboxes("afterRoleIds", afterRoles);
    noneBox.innerHTML = roleCheckboxes("noneRoleIds", noneRoles);
    frontBox.querySelectorAll('input[name="frontRoleIds"]').forEach((input) => {
      input.addEventListener("change", () => {
        renderMemberQtySettings("front");
        updateEstimate();
      });
    });
    afterBox.querySelectorAll('input[name="afterRoleIds"]').forEach((input) => {
      input.addEventListener("change", () => {
        renderMemberQtySettings("after");
        updateEstimate();
      });
    });
    noneBox.querySelectorAll('input[name="noneRoleIds"]').forEach((input) => {
      input.addEventListener("change", () => {
        renderMemberQtySettings("none");
        updateEstimate();
      });
    });
    renderMemberQtySettings("front");
    renderMemberQtySettings("after");
    renderMemberQtySettings("none");
    updateEstimate();
  }

  function renderMemberQtySettings(side) {
    const box = app.querySelector(side === "front" ? "#frontQtySettings" : side === "after" ? "#afterQtySettings" : "#noneQtySettings");
    const phase = side === "front" ? "front" : side === "after" ? "after" : "none";
    const oldValues = new FormData(form);
    const roleIds = checkedValues(form, side === "front" ? "frontRoleIds" : side === "after" ? "afterRoleIds" : "noneRoleIds");
    if (!roleIds.length) {
      box.innerHTML = `<div class="empty">请选择${phase === "none" ? "普通" : phaseLabel(phase)}角色后填写数量</div>`;
      return;
    }
    box.innerHTML = `
      <div class="table-wrap">
        <table class="qty-table">
          <thead><tr><th>角色</th><th>数量</th></tr></thead>
          <tbody>
            ${roleIds
              .map((roleId) => {
                const role = findRole(roleId);
                const inputName = `${side}Qty:${roleId}`;
                return `
                  <tr>
                    <td>${escapeHtml(role ? roleDisplayName(role) : "已删除角色")}</td>
                    <td><input name="${inputName}" type="number" min="0" value="${oldValues.get(inputName) ?? 0}" /></td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
    box.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateEstimate));
  }

  function renderTruckFields() {
    if (form.truckMode.value === "invalid") {
      truckFields.innerHTML = `
        <div class="grid three">
          <label>开始日期<input name="startDate" type="date" /></label>
          <label>截止日期<input name="endDate" type="date" /></label>
          <label>所需推车条数<input name="requiredTrucks" type="number" min="0" readonly /></label>
        </div>
        <div class="grid three">
          <label>上传推车截图（时间1，可选）<input name="shot1" type="file" accept="image/*" /></label>
          <label>上传推车截图（时间2，可选）<input name="shot2" type="file" accept="image/*" /></label>
          <label>上传推车截图（时间3，可选）<input name="shot3" type="file" accept="image/*" /></label>
        </div>
        <div class="actions">
          <label class="checkbox-line"><input name="truckOk" type="checkbox" /> 达标</label>
          <label class="checkbox-line"><input name="summaryLow" type="checkbox" /> 无效推车数达标，按照最低标准上捆</label>
          <label class="checkbox-line"><input name="summaryLie" type="checkbox" /> 躺吃，按照躺吃标准上捆</label>
        </div>
      `;
    } else {
      truckFields.innerHTML = `
        <div class="grid">
          <label>有效推车条数<input name="validTruckCount" type="number" min="0" value="0" /></label>
          <label>推车明细<textarea name="pushedLines" placeholder="井 泉 10&#10;小羊 露 4"></textarea></label>
          <div class="result-line compact-result">
            <span>推车数量总和</span>
            <strong id="pushedQtyTotal">0</strong>
          </div>
        </div>
        <div class="grid three">
          <label>上传推车截图（时间1，可选）<input name="shot1" type="file" accept="image/*" /></label>
          <label>上传推车截图（时间2，可选）<input name="shot2" type="file" accept="image/*" /></label>
          <label>上传推车截图（时间3，可选）<input name="shot3" type="file" accept="image/*" /></label>
        </div>
        <div class="actions">
          <label class="checkbox-line"><input name="validPartial" type="checkbox" /> 有效推车数不够解捆，但可以减捆一部分</label>
          <label class="checkbox-line"><input name="validEnough" type="checkbox" /> 有效推车数够解捆</label>
        </div>
      `;
    }
    truckFields.querySelectorAll("input,textarea").forEach((item) => item.addEventListener("input", updateEstimate));
    bindDateCalc();
    updateEstimate();
  }

  function updateEstimate() {
    const data = new FormData(form);
    const pushedTotal = app.querySelector("#pushedQtyTotal");
    if (pushedTotal) pushedTotal.textContent = pushedQuantityTotal(data.get("pushedLines"));
    estimate.textContent = calculateEstimate(data);
  }

  form.grainId.addEventListener("change", fillMemberRoles);
  form.eatType.addEventListener("change", updateEstimate);
  app.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      app.querySelectorAll("[data-mode]").forEach((item) => item.classList.remove("active"));
      btn.classList.add("active");
      form.truckMode.value = btn.dataset.mode;
      renderTruckFields();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const selected = selectedSubmissionItems(data);
    if (!data.get("grainId") || !selected.length) return notify("请至少填写一个角色数量");
    runAction(async () => {
      const inserted = await db.insert("member_submissions", {
        grain_id: data.get("grainId"),
        cn: data.get("cn").trim(),
        eat_type: data.get("eatType"),
        truck_mode: data.get("truckMode"),
        estimated_bundles: calculateEstimate(data),
        manual_bundles: null,
        confirmed: false,
      });
      const submission = Array.isArray(inserted) ? inserted[0] : inserted;
      await db.insert(
        "submission_role_items",
        selected.map((item) => ({
          submission_id: submission.id,
          role_id: item.role_id,
          phase: item.phase,
          quantity: item.quantity,
          calculated_bundles: item.calculated_bundles,
        }))
      );
    }, "已提交");
  });

  fillMemberRoles();
  renderTruckFields();
}

function bindDateCalc() {
  const form = app.querySelector("#memberForm");
  const start = form?.querySelector("[name=startDate]");
  const end = form?.querySelector("[name=endDate]");
  const required = form?.querySelector("[name=requiredTrucks]");
  if (!start || !end || !required) return;
  const update = () => {
    if (!start.value || !end.value) return;
    const days = Math.max(0, Math.ceil((new Date(end.value) - new Date(start.value)) / 86400000) + 1);
    required.value = days * 3;
  };
  start.addEventListener("change", update);
  end.addEventListener("change", update);
}

function selectedSubmissionItems(data) {
  const eatType = data.get("eatType");
  const front = data.getAll("frontRoleIds").map((roleId) => ({
    role_id: roleId,
    phase: "front",
    quantity: numberValue(data.get(`frontQty:${roleId}`), 0),
    calculated_bundles: calculatePhaseEstimate("front", roleId, numberValue(data.get(`frontQty:${roleId}`), 0), eatType),
  }));
  const after = data.getAll("afterRoleIds").map((roleId) => ({
    role_id: roleId,
    phase: "after",
    quantity: numberValue(data.get(`afterQty:${roleId}`), 0),
    calculated_bundles: calculatePhaseEstimate("after", roleId, numberValue(data.get(`afterQty:${roleId}`), 0), eatType),
  }));
  const none = data.getAll("noneRoleIds").map((roleId) => ({
    role_id: roleId,
    phase: "none",
    quantity: numberValue(data.get(`noneQty:${roleId}`), 0),
    calculated_bundles: calculatePhaseEstimate("none", roleId, numberValue(data.get(`noneQty:${roleId}`), 0), eatType),
  }));
  return [...front, ...after, ...none].filter((item) => item.quantity > 0);
}

function calculateEstimate(data) {
  const eatType = data.get("eatType");
  const truckMode = data.get("truckMode");
  const normalBundles = selectedSubmissionItems(data).reduce((sum, item) => sum + item.calculated_bundles, 0);
  if (truckMode !== "valid") return normalBundles;
  const pushedQty = pushedQuantityTotal(data.get("pushedLines"));
  const firstSelected = selectedSubmissionItems(data)[0];
  const rule = firstSelected ? findRule(firstSelected.phase, firstSelected.role_id) : null;
  const deduction = rule ? Math.floor(pushedQty / Math.max(rule.valid_qty, 1)) * rule.valid_deduct : 0;
  return Math.max(0, normalBundles - deduction);
}

function pushedQuantityTotal(value) {
  return String(value || "")
    .split(/\r?\n/)
    .reduce((sum, line) => {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 3) return sum;
      const qty = Number(parts[parts.length - 1]);
      return Number.isFinite(qty) ? sum + qty : sum;
    }, 0);
}

function calculatePhaseEstimate(phase, roleId, qty, eatType) {
  if (!roleId || qty <= 0) return 0;
  const rule = findRule(phase, roleId);
  if (!rule) return 0;
  if (eatType === "lie") return Math.ceil(qty / Math.max(rule.lie_qty, 1)) * rule.lie_bundle;
  return Math.ceil(qty / Math.max(rule.normal_qty, 1)) * rule.normal_bundle;
}

function exportCsv() {
  const rows = [];
  const groups = {};
  state.submissions.forEach((item) => {
    const summary = roleSummary(item.id);
    const key = `${getGrain(item.grain_id)?.name || "已删除谷名"}+${summary.includes("花前") && summary.includes("花后") ? "花前花后" : summary.includes("花前") ? "花前" : summary.includes("花后") ? "花后" : "不分"}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  });
  Object.entries(groups).forEach(([group, items]) => {
    rows.push([group, "", ""]);
    rows.push(["cn", "角色及数量", "最终捆数"]);
    items.forEach((item) => rows.push([item.cn, roleSummary(item.id), item.manual_bundles ?? item.estimated_bundles]));
    rows.push(["", "", ""]);
  });
  if (!rows.length) return notify("暂无可导出的数据");
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "捆数计算导出.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function getGrain(id) {
  return state.grains.find((grain) => grain.id === id);
}

function rolesForGrain(grainId) {
  return state.roles.filter((role) => role.grain_id === grainId);
}

function findRole(id) {
  return state.roles.find((role) => role.id === id);
}

function findRule(phase, roleId) {
  return state.rules.find((rule) => rule.phase === phase && rule.role_id === roleId);
}

function findExistingRoleRule(grainId, phase, roleId) {
  return state.rules.find((rule) => rule.grain_id === grainId && rule.phase === phase && rule.role_id === roleId);
}

function roleOptions(roles) {
  return roles.map((role) => `<option value="${role.id}">${escapeHtml(roleDisplayName(role))}</option>`).join("");
}

function roleCheckboxes(name, roles) {
  if (!roles.length) return `<div class="empty compact">暂无可选角色</div>`;
  return roles
    .map(
      (role) => `
        <label class="choice-check">
          <input name="${name}" type="checkbox" value="${role.id}" />
          <span>${escapeHtml(roleDisplayName(role))}</span>
        </label>
      `
    )
    .join("");
}

function checkedValues(scope, name) {
  return Array.from(scope.querySelectorAll(`input[name="${name}"]:checked`)).map((input) => input.value);
}

function roleSummary(submissionId) {
  return state.submissionItems
    .filter((item) => item.submission_id === submissionId)
    .map((item) => {
      const role = findRole(item.role_id);
      return `${role ? roleDisplayNameForPhase(role, item.phase) : "已删除角色"}${item.quantity}`;
    })
    .join("、");
}

function roleDisplayName(role) {
  if (!role) return "";
  return role.phase === "none" ? role.name : `${role.name}（${phaseLabel(role.phase)}）`;
}

function roleDisplayNameForPhase(role, phase) {
  if (phase === "none") return role.name;
  return `${role.name}（${phaseLabel(phase)}）`;
}

function phaseLabel(phase) {
  return PHASE_LABEL[phase] || phase;
}

function numberValue(value, fallback) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function shortError(error) {
  return String(error?.message || error).slice(0, 120);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

boot();
