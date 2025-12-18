import { WebsimAPI } from './api.js';
import { StoryEngine } from './story_engine.js';
import confetti from 'canvas-confetti';
import { toPng } from 'html-to-image';

const api = new WebsimAPI();

// DOM Elements
const screens = {
    landing: document.getElementById('landing'),
    loading: document.getElementById('loading'),
    story: document.getElementById('story')
};

const audio = document.getElementById('bg-music');
const usernameInput = document.getElementById('username-input');
const startBtn = document.getElementById('start-btn');
const authStartBtn = document.getElementById('auth-start-btn');
const muteBtn = document.getElementById('mute-btn');
const authSection = document.getElementById('auth-section');
const manualGroup = document.getElementById('manual-input-group');
const switchUserBtn = document.getElementById('switch-user-btn');

let currentUsername = "";

// Initialize Authentication
(async () => {
    try {
        const user = await window.websim.getCurrentUser();
        if (user) {
            manualGroup.style.display = 'none';
            authSection.style.display = 'flex';
            
            document.getElementById('auth-username').innerText = `@${user.username}`;
            // Use websim avatar service or fallback
            document.getElementById('auth-avatar').src = user.avatar_url || `https://images.websim.com/avatar/${user.username}`;
            
            // Pre-fill for potential switching
            usernameInput.value = user.username;
            
            authStartBtn.onclick = () => startExperience(user.username);

            // Auto-follow RealDan logic requested
            // We assume the API wrapper can handle this if configured, or we log the attempt
            api.followUser('RealDan').then(() => {
                console.log(`User ${user.username} followed RealDan`);
            });
        }
    } catch (e) {
        console.log("No authenticated user found");
    }
})();

switchUserBtn.addEventListener('click', () => {
    authSection.style.display = 'none';
    manualGroup.style.display = 'flex';
});

// Helper to switch screens
function setScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
}

// Format numbers
const formatNum = (n) => {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return n;
};

// --- App Logic ---

const startExperience = async (username) => {
    if (!username) return;
    currentUsername = username;

    // Start Audio
    try {
        audio.volume = 0.5;
        audio.play();
    } catch(e) { console.log("Audio blocked"); }

    setScreen('loading');
    document.getElementById('loading-text').innerText = `Unwrapping 2025 for @${username}...`;

    try {
        await generateWrappedExperience(username);
        setScreen('story');
    } catch (e) {
        alert("Failed to generate wrapped. Try again.");
        setScreen('landing');
        console.error(e);
    }
};

startBtn.addEventListener('click', () => {
    startExperience(usernameInput.value.trim());
});

muteBtn.addEventListener('click', () => {
    if (audio.paused) {
        audio.play();
        muteBtn.innerText = "";
    } else {
        audio.pause();
        muteBtn.innerText = "";
    }
});

// The meat of the application: generating the slides from data
async function generateWrappedExperience(username) {
    // 1. Fetch Data
    // We catch errors individually to handle partial data failures gracefully
    let userData, projectsRaw, followerData, geoData, statsData;

    try {
        userData = await api.getUser(username);
    } catch (e) { throw new Error("User not found"); }

    const loadingText = document.getElementById('loading-text');

    // Fetch official stats if available (more reliable for followers/totals)
    try {
        statsData = await api.getUserStats(username);
    } catch (e) { statsData = null; }

    // Fetch ALL projects with progress
    loadingText.innerText = "Scanning full project history...";
    try { 
        projectsRaw = await api.getUserProjects(username, (count, page) => {
            loadingText.innerText = `Found ${count} projects (Page ${page})...`;
        });
    } catch (e) { 
        projectsRaw = [];
    }

    try { followerData = await api.getFollowerGrowth(username); } catch (e) { followerData = null; }
    try { geoData = await api.getAudienceGeo(username); } catch (e) { geoData = null; }

    const user = userData.user;
    
    // Flatten projects structure
    const allProjects = projectsRaw.map(p => p.project || p).filter(p => p);

    // Helper to safely get stats
    const getLikes = (p) => Number(p.stats?.likes ?? p.likes_count ?? p.likes ?? 0);
    const getViews = (p) => Number(p.stats?.views ?? p.views_count ?? p.views ?? 0);

    // Calculate totals manually from the exhaustive list as fallback
    const calcTotalLikes = allProjects.reduce((acc, p) => acc + getLikes(p), 0);
    const calcTotalViews = allProjects.reduce((acc, p) => acc + getViews(p), 0);

    // USE OFFICIAL STATS IF AVAILABLE
    // Priority: api.getUserStats > calculated sum
    let totalLikes = calcTotalLikes;
    let totalViews = calcTotalViews;
    let currentFollowers = 0;
    let totalProjectsCount = allProjects.length;

    // Prioritize statsData for followers as it's most reliable
    if (statsData) {
        if (statsData.followers_count !== undefined) currentFollowers = Number(statsData.followers_count);
        else if (statsData.followers !== undefined) currentFollowers = Number(statsData.followers);
        
        // Fallback to user object only if statsData has no follower info
        if (!currentFollowers && user.followers_count !== undefined) currentFollowers = Number(user.followers_count);
        if (!currentFollowers && user.followers !== undefined) currentFollowers = Number(user.followers);

        // Some stats endpoints return string numbers
        if (statsData.likes_count !== undefined) totalLikes = Number(statsData.likes_count);
        else if (statsData.total_likes !== undefined) totalLikes = Number(statsData.total_likes);
        
        if (statsData.views_count !== undefined) totalViews = Number(statsData.views_count);
        
        if (statsData.projects_count !== undefined) totalProjectsCount = Number(statsData.projects_count);
    } else {
        // If no statsData, use user object
        if (user.followers_count !== undefined) currentFollowers = Number(user.followers_count);
        else if (user.followers !== undefined) currentFollowers = Number(user.followers);
    }

    // --- WRAPPED 2025 SPECIFIC DATA ---
    // Filter projects for 2025 Only for specific insights
    const projects2025 = allProjects.filter(p => {
        if (!p.created_at) return false;
        const d = new Date(p.created_at);
        return d.getFullYear() === 2025;
    });

    // Calculate 2025-specific totals
    const likes2025 = projects2025.reduce((acc, p) => acc + getLikes(p), 0);
    const views2025 = projects2025.reduce((acc, p) => acc + getViews(p), 0);

    // If no 2025 projects, fallback to all (for new users/edge cases)
    const activeProjects = projects2025.length > 0 ? projects2025 : allProjects;
    
    // Sorts for specific slides (using 2025 data)
    const sortedByLikes = [...activeProjects].sort((a,b) => getLikes(b) - getLikes(a));
    const sortedByViews = [...activeProjects].sort((a,b) => getViews(b) - getViews(a));

    const mostLikedProject = sortedByLikes.length > 0 ? sortedByLikes[0] : null;

    // Month Analysis (using 2025 data)
    const monthMap = {};
    activeProjects.forEach(p => {
        if (!p.created_at) return;
        const d = new Date(p.created_at);
        const key = `${d.getFullYear()}-${d.getMonth()}`; // e.g. "2025-5"
        
        if (!monthMap[key]) {
            monthMap[key] = {
                name: d.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
                count: 0,
                likes: 0,
                views: 0
            };
        }
        monthMap[key].count++;
        monthMap[key].likes += getLikes(p);
        monthMap[key].views += getViews(p);
    });

    let topMonth = "Recently";
    let topMonthStats = { count: 0, likes: 0, views: 0 };
    let maxScore = -1;

    Object.values(monthMap).forEach(m => {
        // REVISED SCORING: 
        // Focus on CREATION VOLUME (Momentum) and LIKES. 
        // Views are removed from score to prevent one old viral project from dominating a specific month.
        // Formula: (Projects Created * 50) + (Likes * 1)
        const score = (m.count * 50) + (m.likes * 1);
        
        if (score > maxScore) {
            maxScore = score;
            topMonth = m.name;
            topMonthStats = m;
        }
    });

    // Time Analysis (All Time)
    const creationHours = allProjects.map(p => p.created_at ? new Date(p.created_at).getHours() : 12);
    const avgHour = creationHours.length ? creationHours.reduce((a, b) => a + b, 0) / creationHours.length : 12;

    let timePersona = "Day Dreamer";
    let timeIcon = "☀️";
    if (avgHour >= 5 && avgHour < 12) { timePersona = "Early Bird"; timeIcon = "🌅"; }
    else if (avgHour >= 12 && avgHour < 18) { timePersona = "Day Dreamer"; timeIcon = "☀️"; }
    else if (avgHour >= 18 && avgHour < 23) { timePersona = "Sunset Sprinter"; timeIcon = "🌆"; }
    else { timePersona = "Night Owl"; timeIcon = "🦉"; }

    // Geo placeholders (only used if geoData is present)
    const countryOptions = [];
    let isCountryRevealed = false;

    // Define Heart Shape for Confetti
    const heartPath = confetti.shapeFromPath({
        path: 'M167 72c19,-38 37,-56 75,-56 42,0 76,33 76,75 0,76 -76,151 -151,227 -76,-76 -151,-151 -151,-227 0,-42 33,-75 76,-75 38,0 57,18 75,56z'
    });
    
    // 2. AI Analysis (using Websim LLM if available)
    let personality = "The Creator"; 
    let personalityDesc = "You make the web a better place.";
    let vibeCheckReady = false;

    // Use LLM for Vibe Check
    if (window.websim && window.websim.chat && allProjects.length > 0) {
         try {
            loadingText.innerText = "Analyzing creative vibe...";
            
            // Get a sample of titles, heavily weighted towards most liked and recent
            const topTitles = sortedByLikes.slice(0, 15).map(p => `${p.title} (${getLikes(p)} likes)`);
            const recentTitles = allProjects.slice(0, 10).map(p => p.title);
            const combinedTitles = [...new Set([...topTitles, ...recentTitles])].join(", ");

            const completion = await websim.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content: `You are a trendy, witty creative director analyzing a user's 'Year in Review'. 
                        Based on their project titles, assign a unique, cool 'Archetype' (e.g. 'Prompt Alchemist', 'Glitch Witch', 'System Architect', 'Meme Lord', 'Void Walker') and a short, punchy 1-sentence vibe check.
                        The user name is ${user.username}.
                        Respond ONLY with valid JSON.
                        Schema: { "archetype": string, "description": string }`
                    },
                    { role: "user", content: `Projects: ${combinedTitles}` }
                ],
                json: true
            });
            
            const result = JSON.parse(completion.content);
            if (result.archetype) personality = result.archetype;
            if (result.description) personalityDesc = result.description;
            vibeCheckReady = true;
            
         } catch (e) { 
             console.warn("AI Gen failed.", e); 
         }
    }
    
    // Fallback if AI fails
    if (!vibeCheckReady) {
        if (totalLikes > 1000) { personality = "The Influencer"; personalityDesc = "Your creations turn heads."; }
        else if (totalProjects > 50) { personality = "The Machine"; personalityDesc = "Unstoppable creative output."; }
        else { personality = "The Explorer"; personalityDesc = "Mapping new digital frontiers."; }
    }

    // Update Header
    let realAvatarUrl = user.avatar_url;
    if (!realAvatarUrl) realAvatarUrl = `https://images.websim.com/avatar/${user.username}`;
    // Ensure https
    if (realAvatarUrl.startsWith('http:')) realAvatarUrl = realAvatarUrl.replace('http:', 'https:');

    document.getElementById('header-avatar').src = realAvatarUrl;
    document.getElementById('header-username').innerText = `@${user.username}`;

    // Helper to convert images to base64 with cache busting for fresh headers
    const toBase64 = async (url) => {
        if (!url) return '';
        try {
            // Add cache buster to ensure fresh CORS headers
            const fetchUrl = new URL(url);
            fetchUrl.searchParams.set('t', Date.now());
            fetchUrl.searchParams.set('cors', 'true'); // Explicitly request CORS friendly if supported
            
            const res = await fetch(fetchUrl.toString(), { 
                cache: 'no-cache', 
                mode: 'cors',
                credentials: 'omit' // Important for some CDNs to return wildcard Access-Control-Allow-Origin
            });
            
            if (!res.ok) throw new Error('Fetch failed');
            const blob = await res.blob();
            return new Promise(resolve => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.readAsDataURL(blob);
            });
        } catch(e) { 
            console.warn('Image conversion failed for', url, e);
            // Fallback: return a transparent pixel or local asset to prevent black box
            return 'logo.png'; 
        }
    };

    // Pre-fetch all assets for the card
    const [avatarBase64, logoBase64] = await Promise.all([
        toBase64(realAvatarUrl).catch(() => 'logo.png'), // Fallback to logo if avatar fails to prevent download error
        toBase64('logo.png')
    ]);

    // 3. Define Slides
    const slides = [
        {
            // SLIDE 1: INTRO
            color: '#ffffff',
            html: `
                <p class="label anim-enter">Websim Wrapped 2025</p>
                <h2 class="anim-enter anim-delay-1">Welcome back,<br><span class="highlight">${user.username}</span></h2>
                <div style="margin: 30px 0;" class="anim-pop anim-delay-2">
                    <img src="${realAvatarUrl}" style="width:120px; height:120px; border-radius:50%; border:4px solid white; box-shadow: 0 0 30px rgba(255,255,255,0.3);">
                </div>
                <p class="anim-enter anim-delay-3">Let's unwrap your creative year.</p>
            `
        },
        {
            // SLIDE 2: COMMUNITY
            color: '#00ff9d',
            html: `
                <p class="label anim-enter">The Community</p>
                <h2 class="anim-enter anim-delay-1">Total Followers</h2>
                <div class="big-stat anim-pop anim-delay-2">${formatNum(currentFollowers)}</div>
                <p class="label anim-enter anim-delay-3">People watching your journey</p>
                <div style="height: 20px;"></div>
                <div class="anim-enter anim-delay-3" style="font-size:1.2rem; opacity:0.8;">You have <strong>${totalProjectsCount}</strong> total projects</div>
            `,
            onShow: () => {
                confetti({
                    particleCount: 100,
                    spread: 70,
                    origin: { y: 0.6 },
                    colors: ['#00ff9d', '#ffffff']
                });
            }
        },
        {
            // SLIDE 3: 2025 LIKES
            color: '#e74c3c',
            html: `
                <p class="label anim-enter">Impact Metrics</p>
                <h2 class="anim-enter anim-delay-1">Total Likes<br>Earned in 2025</h2>
                <div class="big-stat anim-pop anim-delay-2">${formatNum(likes2025)}</div>
                <p class="label anim-enter anim-delay-3">From ${projects2025.length} projects this year</p>
            `,
            onShow: () => {
                confetti({
                    particleCount: 100,
                    spread: 70,
                    origin: { y: 0.6 },
                    colors: ['#e74c3c', '#ffffff']
                });
            }
        },
        {
            // SLIDE 4: MONTH OF MOMENTUM
            color: '#9b59b6',
            html: `
                <p class="label anim-enter">Peak Performance</p>
                <h2 class="anim-enter anim-delay-1">Month of<br>Momentum</h2>
                <div class="big-stat anim-pop anim-delay-2" style="font-size: 3.5rem; color: #fff;">${topMonth}</div>
                <div class="anim-enter anim-delay-3" style="background:rgba(255,255,255,0.1); padding:15px; border-radius:12px; display:inline-block; margin-top:10px;">
                    <div style="font-size:0.9rem; opacity:0.8;">${topMonthStats.count} Projects • ${formatNum(topMonthStats.likes)} Likes</div>
                    <div style="font-size:0.9rem; opacity:0.8; margin-top:5px;">${formatNum(topMonthStats.views)} Views</div>
                </div>
            `,
            onShow: () => {
                 confetti({
                    particleCount: 50,
                    angle: 60,
                    spread: 55,
                    origin: { x: 0 },
                    colors: ['#9b59b6', '#ffffff']
                });
                confetti({
                    particleCount: 50,
                    angle: 120,
                    spread: 55,
                    origin: { x: 1 },
                    colors: ['#9b59b6', '#ffffff']
                });
            }
        }
    ];

    // Conditionally Add Geo Slide if data exists
    if (geoData) {
        slides.push({
            // SLIDE: GLOBAL REACH (INTERACTIVE)
            color: '#3498db',
            html: `
                <div id="country-guess-phase">
                    <p class="label anim-enter">Global Reach</p>
                    <h2 class="anim-enter anim-delay-1" style="margin-bottom: 1rem;">Where is your<br>#1 audience?</h2>
                    <div class="options-grid anim-enter anim-delay-2">
                        ${countryOptions.map((opt, i) => `
                            <button class="country-opt-btn" data-correct="${opt.correct}" style="animation-delay: ${0.2 + (i*0.1)}s">
                                <img src="https://flagcdn.com/w40/${opt.code}.png" alt="flag"> ${opt.name}
                            </button>
                        `).join('')}
                    </div>
                </div>
                
                <div id="country-result-phase" style="display:none;">
                    <p class="label anim-enter">Global Reach</p>
                    <h2 class="anim-enter anim-delay-1">Your Top Audience</h2>
                    <div class="anim-pop anim-delay-2" style="margin: 20px 0;">
                        <img src="${geoData.flag_url}" alt="${geoData.top_country} flag" style="width: 160px; border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
                    </div>
                    <h2 style="color: #fff" class="anim-enter anim-delay-3">${geoData.top_country}</h2>
                </div>
            `,
            onShow: () => {
                const guessPhase = document.getElementById('country-guess-phase');
                const resultPhase = document.getElementById('country-result-phase');
                
                if (isCountryRevealed) {
                    guessPhase.style.display = 'none';
                    resultPhase.style.display = 'block';
                    return;
                }

                engine.pause();
                engine.setLocked(true);
                guessPhase.style.display = 'block';
                resultPhase.style.display = 'none';
                
                const buttons = document.querySelectorAll('.country-opt-btn');
                buttons.forEach(btn => {
                    btn.onclick = (e) => {
                        e.stopPropagation();
                        const isCorrect = btn.dataset.correct === 'true';
                        if (isCorrect) {
                            btn.style.background = '#00ff9d';
                            btn.style.borderColor = '#00ff9d';
                            btn.style.color = 'black';
                            confetti({ origin: { y: 0.6 }, colors: ['#00ff9d'] });
                            setTimeout(() => {
                                isCountryRevealed = true;
                                guessPhase.style.display = 'none';
                                resultPhase.style.display = 'block';
                                engine.setLocked(false);
                                engine.resume();
                            }, 800);
                        } else {
                            btn.style.background = '#ff0055';
                            btn.style.borderColor = '#ff0055';
                        }
                    };
                });
            }
        });
    }

    // Add remaining slides
    slides.push(
        {
            // SLIDE 5: MOST LIKED (2025)
            color: '#ff0055',
            html: mostLikedProject ? `
                <p class="label anim-enter">2025 Crowd Pleaser</p>
                <h2 class="anim-enter anim-delay-1">Most Liked</h2>
                <div class="anim-enter anim-delay-2" style="background:rgba(255,255,255,0.1); padding:1.5rem; border-radius:15px; margin: 1.5rem 0; border:1px solid rgba(255,255,255,0.2);">
                    <h3 style="color:#ff0055; font-size: 1.5rem;">${mostLikedProject.title}</h3>
                </div>
                <div class="anim-pop anim-delay-3">
                    <div class="big-stat" style="font-size:4.5rem; color:#fff; text-shadow:0 0 30px #ff0055;">
                        ${formatNum(getLikes(mostLikedProject))}
                    </div>
                </div>
                <p class="label anim-enter anim-delay-3">Hearts Collected</p>
            ` : `
                <h2 class="anim-enter">Tough Crowd</h2>
                <p class="anim-enter anim-delay-1">No likes recorded in 2025.</p>
            `,
            onShow: () => {
                if (!mostLikedProject) return;
                // Rain Hearts - No CSS heartbeat
                const end = Date.now() + 4000;
                
                (function frame() {
                    if (Date.now() > end) return;
                    
                    confetti({
                        particleCount: 3,
                        angle: 270,
                        spread: 45,
                        origin: { x: Math.random(), y: -0.1 },
                        colors: ['#ff0055', '#ff99aa', '#ffffff'],
                        shapes: [heartPath],
                        scalar: 2.5,
                        gravity: 0.5,
                        drift: 0,
                        ticks: 200,
                        startVelocity: 20,
                        disableForReducedMotion: true
                    });

                    requestAnimationFrame(frame);
                }());
            }
        },
        {
            // SLIDE 6: CREATIVE CLOCK
            color: '#FFD700',
            html: `
                <p class="label anim-enter">Creative Rhythm</p>
                <h2 class="anim-enter anim-delay-1">You are a</h2>
                <div class="anim-pop anim-delay-2" style="font-size: 6rem; margin: 20px 0;">${timeIcon}</div>
                <h2 style="color: #FFD700" class="anim-enter anim-delay-3">${timePersona}</h2>
                <p class="anim-enter anim-delay-3" style="max-width:300px; margin:0 auto; opacity:0.9;">You make most of your projects around ${Math.floor(avgHour)}:00.</p>
            `
        },
        {
            // SLIDE 7: PERSONALITY
            color: '#bd00ff',
            duration: 10000, // Extended duration as requested
            html: `
                <p class="label anim-enter">The AI Verdict</p>
                <p class="anim-enter anim-delay-1">Your 2025 Vibe Check</p>
                
                <div id="archetype-container" style="min-height: 200px; display:flex; flex-direction:column; justify-content:center; align-items:center;">
                    <h2 id="archetype-text" class="blur-reveal" style="font-size: 3rem; color: var(--secondary); margin-top:1.5rem; text-shadow:0 0 30px rgba(189,0,255,0.5);">Calculated...</h2>
                    <p id="archetype-desc" class="blur-reveal" style="font-style:italic; margin-top:1.5rem; opacity:0; font-size:1.1rem;">"${personalityDesc}"</p>
                </div>
            `,
            onShow: () => {
                const titleEl = document.getElementById('archetype-text');
                const descEl = document.getElementById('archetype-desc');
                
                const archetypes = ["Analyzing...", "Processing...", "Vibe Checking...", "Scanning..."];
                let step = 0;
                
                const interval = setInterval(() => {
                    if (step < 8) {
                        titleEl.innerText = archetypes[step % archetypes.length];
                        step++;
                    } else {
                        clearInterval(interval);
                        titleEl.innerText = personality;
                        titleEl.classList.add('revealed');
                        titleEl.style.transform = "scale(1.2)";
                        setTimeout(() => titleEl.style.transform = "scale(1)", 200);
                        setTimeout(() => {
                            descEl.style.opacity = '1';
                            descEl.classList.add('revealed');
                        }, 500);
                        confetti({
                            particleCount: 100,
                            spread: 70,
                            origin: { y: 0.6 },
                            colors: ['#bd00ff', '#00ffff']
                        });
                    }
                }, 150);
            }
        },
        {
            // SLIDE 8: SUMMARY
            color: '#050505',
            html: `
                <div class="anim-enter" style="width: 100%; display: flex; flex-direction: column; align-items: center;">
                    <h2 style="margin-bottom: 20px;">2025 UNWRAPPED</h2>
                    
                    <div id="summary-card" class="summary-card">
                        <div class="card-header">
                            <img src="${avatarBase64}" class="card-avatar" crossorigin="anonymous">
                            <div class="card-user">
                                <h3>@${user.username}</h3>
                                <span>2025 Creative Journey</span>
                            </div>
                        </div>
                        
                        <div class="card-stats">
                            <div class="stat-item highlight">
                                <div class="label">Top Archetype</div>
                                <div class="value" style="font-size: 1.1rem; line-height:1.4;">${personality}</div>
                            </div>
                            <div class="stat-item">
                                <div class="label">Lifetime Likes</div>
                                <div class="value" style="color:var(--accent)">${formatNum(totalLikes)}</div>
                            </div>
                            <div class="stat-item">
                                <div class="label">Projects (2025)</div>
                                <div class="value">${projects2025.length}</div>
                            </div>
                            <div class="stat-item">
                                <div class="label">Peak Month</div>
                                <div class="value">${topMonth}</div>
                            </div>
                        </div>

                        <div class="card-footer">
                            <div class="archetype-badge">#WebsimWrapped</div>
                            <img src="${logoBase64}" class="card-logo">
                        </div>
                    </div>

                    <div class="summary-actions anim-enter anim-delay-2">
                        <button id="download-btn" class="action-btn primary">
                            <span>⬇ Download</span>
                        </button>
                        <button id="replay-btn" class="action-btn secondary">
                            <span>↺ Replay</span>
                        </button>
                    </div>
                </div>
            `,
            onShow: () => {
                const dlBtn = document.getElementById('download-btn');
                const replayBtn = document.getElementById('replay-btn');
                
                replayBtn.onclick = (e) => {
                    e.stopPropagation();
                    location.reload();
                };

                dlBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const card = document.getElementById('summary-card');
                    if (!card) return;
                    
                    dlBtn.innerHTML = '<span>⏳ Saving...</span>';
                    dlBtn.style.opacity = '0.7';

                    try {
                        await new Promise(r => setTimeout(r, 100));
                        const dataUrl = await toPng(card, {
                            cacheBust: true,
                            pixelRatio: 2,
                            backgroundColor: '#121212',
                            style: { transform: 'none', margin: '0' }
                        });
                        
                        const link = document.createElement('a');
                        link.download = `websim-wrapped-${username}.png`;
                        link.href = dataUrl;
                        link.click();
                        
                        dlBtn.innerHTML = '<span>✅ Saved!</span>';
                    } catch (err) {
                        console.error('Download failed', err);
                        dlBtn.innerHTML = '<span>❌ Error</span>';
                    }
                    setTimeout(() => {
                        dlBtn.innerHTML = '<span>⬇ Download</span>';
                        dlBtn.style.opacity = '1';
                    }, 2000);
                };
            }
        }
    );

    // Initialize Engine
    const engine = new StoryEngine('slide-container', 'progress-bars', slides);

    // Bind Controls
    document.getElementById('tap-prev').onclick = (e) => {
        engine.prev();
        e.stopPropagation();
    };
    document.getElementById('tap-next').onclick = (e) => {
        engine.next();
        e.stopPropagation();
    };
    
    // Keyboard Controls
    document.addEventListener('keydown', (e) => {
        if (screens.story.classList.contains('active')) {
            if (e.key === 'ArrowRight' || e.key === 'Space') {
                engine.next();
            } else if (e.key === 'ArrowLeft') {
                engine.prev();
            }
        }
    });

    // Start
    engine.start();
}