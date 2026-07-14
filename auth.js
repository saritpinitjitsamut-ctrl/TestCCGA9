// Supabase Configuration — โหลดจาก config.js (ถูก gitignore แล้ว)
// ถ้าเปิดหน้าเว็บแล้วไม่ทำงาน ให้ตรวจสอบว่ามีไฟล์ config.js อยู่ในโฟลเดอร์
if (!window.SUPABASE_CONFIG) {
    document.addEventListener('DOMContentLoaded', () => {
        document.body.innerHTML = `
            <div style="font-family:'Kanit',sans-serif;text-align:center;padding:50px;color:white;background:#050811;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;">
                <h2 style="color:#f87171;">⚠️ ไม่พบไฟล์ config.js</h2>
                <p style="color:#94a3b8;margin:20px 0;">กรุณาสร้างไฟล์ <code style="background:#1e293b;padding:4px 8px;border-radius:6px;color:#fbbf24;">config.js</code> โดยคัดลอกจาก <code style="background:#1e293b;padding:4px 8px;border-radius:6px;color:#fbbf24;">config.example.js</code> แล้วใส่ค่า Supabase URL และ KEY ของคุณ</p>
                <p style="color:#64748b;font-size:0.85rem;">ดูวิธีติดตั้งใน README.md</p>
            </div>`;
    });
}

// Initialize Supabase
let supabaseClient = null;
if (window.supabase && window.SUPABASE_CONFIG) {
    supabaseClient = window.supabase.createClient(window.SUPABASE_CONFIG.URL, window.SUPABASE_CONFIG.KEY);
}

// Page Role Mapping
const PAGE_ROLES = {
    'index.html': ['Admin', 'Ceo'],

    'dashboard.html': ['Admin', 'Ceo'],

    'executive_dashboard.html': ['Ceo'],
    'production.html': ['pdtPerson', 'Ceo'],
    'production_history.html': ['Ceo'],
    'damage_report.html': ['Ceo'],
    'material_prep.html': ['Ceo', 'APRD'],
    'stock_management.html': ['Ceo', 'APRD', 'Admin'],
    'stock_bom_manage.html': ['Ceo'],
    'sku_manage.html': ['Ceo'],
    'backup_stock.html': ['Ceo', 'Admin'],
    'user_management.html': ['Ceo']
};


async function checkAuth() {
    if (!supabaseClient) return;

    const { data: { session } } = await supabaseClient.auth.getSession();
    const pathParts = window.location.pathname.split('/');
    const currentPage = pathParts[pathParts.length - 1] || 'index.html';

    // If on login page, just check if already logged in
    if (currentPage === 'login.html') {
        if (session) {
            redirectBasedOnRole(session.user);
        }
        return;
    }

    // Not logged in -> Redirect to login
    if (!session) {
        window.location.href = 'login.html';
        return;
    }

    // Fetch user role
    const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();

    if (error || !profile) {
        console.error("Auth Error:", error);
        // Error handling for missing profile
        document.body.innerHTML = `
            <div style="font-family:'Kanit', sans-serif; text-align:center; padding:50px; color:white; background:#050811; min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                <h2 style="color:#f87171;">⚠️ ไม่พบข้อมูลสิทธิ์การใช้งาน</h2>
                <p style="color:#94a3b8; margin: 20px 0;">ID ของคุณคือ: <code style="background:#1e293b; padding:4px 8px; border-radius:6px; color:#fbbf24;">${session.user.id}</code></p>
                <p style="color:#94a3b8;">กรุณาคัดลอก ID ด้านบนไปเพิ่มในตาราง profiles และกำหนดสิทธิ์ (Admin, Ceo หรือ pdtPerson)</p>
                <button onclick="auth.logout()" style="margin-top:30px; padding:12px 24px; cursor:pointer; background:#1e293b; border:1px solid #334155; color:white; border-radius:12px; font-family:inherit;">
                    🚪 กลับไปหน้า Login
                </button>
            </div>`;
        return;
    }

    const userRole = profile.role;
    window.auth.role = userRole; // Expose role
    let pagePermissions = [];
    if (userRole !== 'Ceo') {
        const { data: permissionRows, error: permissionError } = await supabaseClient
            .from('user_page_permissions')
            .select('page_key, can_access')
            .eq('user_id', session.user.id);

        if (!permissionError) pagePermissions = permissionRows || [];
        else console.warn('Unable to load page permissions; using role defaults:', permissionError.message);
    }
    window.auth.pagePermissions = pagePermissions;
        // Prevent Admin role from accessing certain pages
        try {
            const forbiddenForAdmin = ['stock_management.html'];
            const path = window.location.pathname || window.location.href;
            const currentPage = path.split('/').pop();
            if (userRole === 'Admin' && forbiddenForAdmin.includes(currentPage)) {
                // Redirect Admin away from this page and notify
                alert('สิทธิ์ไม่เพียงพอ: ผู้ใช้งานในกลุ่ม Admin ไม่สามารถเข้าหน้านี้ได้');
                // Prefer sending to dashboard or backup stock
                const fallback = 'backup_stock.html';
                window.location.replace(fallback);
            }
        } catch (e) { console.warn('RBAC redirect check failed', e); }
    const allowedRoles = PAGE_ROLES[currentPage];


    // Initialize UI with user info and filters
    initUI(session.user, userRole, pagePermissions);

    const pageAccessPermissions = pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'));
    const hasCustomPermissions = pageAccessPermissions.length > 0;
    const customPermission = pageAccessPermissions.find(item => item.page_key === currentPage);
    const isAllowed = userRole === 'Ceo'
        || (hasCustomPermissions ? customPermission?.can_access === true : (!allowedRoles || allowedRoles.includes(userRole)));

    if (!isAllowed) {
        alert("ขออภัย คุณไม่มีสิทธิ์เข้าถึงหน้านี้ (สิทธิ์ของคุณคือ: " + userRole + ")");
        redirectBasedOnRole(session.user, userRole, pagePermissions);
    }

    window.dispatchEvent(new CustomEvent('auth-ready', {
        detail: { role: userRole, permissions: pagePermissions }
    }));
}

function initUI(user, role, pagePermissions = []) {
    // 1. Update User Display Area
    const displayArea = document.getElementById('user-display-area');
    if (displayArea) {
        const roleColors = {
            'Admin': 'var(--primary)',
            'Ceo': 'var(--status-success-text)',
            'pdtPerson': 'var(--status-pending-text)',
            'APRD': 'var(--purple)'
        };

        const color = roleColors[role] || 'var(--muted-strong)';
        
        displayArea.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;background:var(--surface);padding:7px 12px;border-radius:12px;border:1px solid var(--border-strong);box-shadow:0 4px 12px var(--surface-shadow);font-size:0.85rem;">
                <span style="color:var(--muted-strong);">👤</span>
                <span style="color:var(--text-main);font-weight:600;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${user.email}">${user.email}</span>
                <span style="width:1px;height:16px;background:var(--border-strong);margin:0 4px;"></span>
                <span style="color: ${color}; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em;">${role}</span>
            </div>
        `;
    }

    // 2. Role-based Visibility Filtering
    const elements = document.querySelectorAll('[data-allowed-roles]');
    elements.forEach(el => {
        const allowedStr = el.getAttribute('data-allowed-roles');
        if (allowedStr) {
            const allowed = allowedStr.split(',').map(r => r.trim());
            if (!allowed.includes(role)) {
                el.style.display = 'none';
            } else {
                // Ensure it's visible if it was hidden before (e.g. state change)
                if (el.style.display === 'none') el.style.display = '';
            }
        }
    });

    const pageAccessPermissions = pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'));
    if (role !== 'Ceo' && pageAccessPermissions.length > 0) {
        const grantedPages = new Set(
            pageAccessPermissions.filter(item => item.can_access).map(item => item.page_key)
        );
        document.querySelectorAll('a[href]').forEach(link => {
            const href = (link.getAttribute('href') || '').split('?')[0].split('#')[0];
            if (href.endsWith('.html') && href !== 'login.html' && !grantedPages.has(href)) {
                link.style.display = 'none';
            }
        });
    }

    console.log(`UI Initialized for ${user.email} as ${role}`);
}

function redirectBasedOnRole(user, role = null, pagePermissions = null) {
    if (role) {
        const pageAccessPermissions = Array.isArray(pagePermissions)
            ? pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'))
            : [];
        if (role !== 'Ceo' && pageAccessPermissions.length > 0) {
            const firstAllowed = pageAccessPermissions.find(item => item.can_access === true);
            if (firstAllowed) window.location.href = firstAllowed.page_key;
            else logout();
            return;
        }
        if (role === 'pdtPerson') window.location.href = 'production.html';
        else if (role === 'Admin') window.location.href = 'index.html';
        else if (role === 'Ceo') window.location.href = 'index.html';
        else if (role === 'APRD') window.location.href = 'material_prep.html';

        return;

    }

    // Fetch role if not provided
    supabaseClient.from('profiles').select('role').eq('id', user.id).single().then(({ data }) => {
        if (data) redirectBasedOnRole(user, data.role);
        else {
            // No profile found during redirection, show the error state or redirect to login
            window.location.reload(); 
        }
    });
}

async function logout() {
    if (supabaseClient) {
        await supabaseClient.auth.signOut();
        window.location.href = 'login.html';
    }
}

function hasPermission(permissionKey) {
    if (!permissionKey) return false;
    if (window.auth?.role === 'Ceo') return true;
    return (window.auth?.pagePermissions || []).some(item =>
        item.page_key === permissionKey && item.can_access === true
    );
}

// Run auth check on load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAuth);
} else {
    checkAuth();
}

// Export for use in pages
window.auth = {
    supabase: supabaseClient,
    logout: logout,
    hasPermission: hasPermission,
    role: null, // Will be set after checkAuth
    pagePermissions: []
};
