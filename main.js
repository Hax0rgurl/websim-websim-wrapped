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
    // Fetch multiple lists to ensure we get the best data (Top Liked/Viewed + Recent)
    const [userData, statsData, recentProjectsData, topLikedData, topViewedData, followerData, geoData] = await Promise.all([
        api.getUser(username),
        api.getUserStats(username),
        api.getUserProjects(username, 100, 'created_at'),
        api.getUserProjects(username, 50, 'likes'),
        api.getUserProjects(username, 50, 'views'),
        api.getFollowerGrowth(username),
        api.getAudienceGeo(username)
    ]);

    const user = userData.user;
    // const allStats = statsData.stats; // unused var in original scope, but accessible via statsData.stats if needed

    // Merge project lists (Deduplicate by ID) to get comprehensive 2025 data
    const projectMap = new Map();
    const addProjs = (list) => {
        if (!list?.projects?.data) return;
        list.projects.data.forEach(p => projectMap.set(p.project.id, p));
    };
    addProjs(recentProjectsData);
    addProjs(topLikedData);
    addProjs(topViewedData);
    
    const allFetchedProjects = Array.from(projectMap.values());

    // Filter projects by date: 1/1/2025 to 12/5/2025
    const startDate = new Date('2025-01-01T00:00:00Z');
    const endDate = new Date('2025-12-05T23:59:59Z');

    const projects = allFetchedProjects.filter(p => {
        const d = new Date(p.project.created_at);
        return d >= startDate && d <= endDate;
    });

    // Helper to safely get stats (handles different API response shapes)
    const getLikes = (p) => p.stats?.likes ?? p.likes_count ?? p.likes ?? 0;
    const getViews = (p) => p.stats?.views ?? p.views_count ?? p.views ?? 0;

    // Sorts for specific slides
    const sortedByLikes = [...projects].sort((a,b) => getLikes(b.project) - getLikes(a.project));
    const sortedByViews = [...projects].sort((a,b) => getViews(b.project) - getViews(a.project));

    const mostLikedProject = sortedByLikes.length > 0 ? sortedByLikes[0].project : null;
    const mostViewedProject = sortedByViews.length > 0 ? sortedByViews[0].project : null;

    // Define Heart Shape for Confetti
    const heartPath = confetti.shapeFromPath({
        path: 'M167 72c19,-38 37,-56 75,-56 42,0 76,33 76,75 0,76 -76,151 -151,227 -76,-76 -151,-151 -151,-227 0,-42 33,-75 76,-75 38,0 57,18 75,56z'
    });
    
    // New Stats for extra subjects
    // 1. Month of Momentum (Weighted Score)
    const monthStats = {};
    projects.forEach(p => {
        const m = new Date(p.project.created_at).toLocaleString('default', { month: 'long' });
        if (!monthStats[m]) monthStats[m] = { count: 0, likes: 0, views: 0 };
        monthStats[m].count++;
        monthStats[m].likes += getLikes(p.project);
        monthStats[m].views += getViews(p.project);
    });

    let topMonth = "January";
    let maxScore = -1;
    let topMonthStats = { count: 0, likes: 0, views: 0 };

    Object.entries(monthStats).forEach(([m, s]) => {
        // User Logic: Projects (Least), Views (Medium), Likes (Most)
        // Score = (Likes * 10) + (Views * 0.05) + (Projects * 1)
        const score = (s.likes * 10) + (s.views * 0.05) + (s.count * 1);
        if (score > maxScore) {
            maxScore = score;
            topMonth = m;
            topMonthStats = s;
        }
    });

    const totalProjects = projects.length;
    
    // Calculate 2025 specific stats (approximated from filtered projects)
    const yearLikes = projects.reduce((acc, curr) => acc + getLikes(curr.project), 0);
    const yearViews = projects.reduce((acc, curr) => acc + getViews(curr.project), 0);
    
    // Fix Follower Count: Clamp to actual followers if available (to prevent "more gained than total")
    let followersGained = followerData.growth;
    const currentFollowers = user.followers || user.followers_count;
    if (currentFollowers !== undefined && followersGained > currentFollowers) {
        followersGained = Math.floor(currentFollowers * 0.2) + 1; // Assume 20% growth if data mismatch
    }

    // Track state for interactive elements to prevent re-locking on revisit
    let isCountryRevealed = false;

    // Country Guessing Game Setup
    const countryList = [
        { name: "United States", code: "us" }, { name: "Germany", code: "de" }, { name: "Brazil", code: "br" }, 
        { name: "Japan", code: "jp" }, { name: "United Kingdom", code: "gb" }, { name: "Canada", code: "ca" },
        { name: "France", code: "fr" }, { name: "South Korea", code: "kr" }, { name: "Australia", code: "au" }, 
        { name: "India", code: "in" }, { name: "Sweden", code: "se" }, { name: "Netherlands", code: "nl" }
    ];
    
    // Helper to get code
    const getCode = (name) => {
        if (name === geoData.top_country) return geoData.country_code.toLowerCase();
        const found = countryList.find(c => c.name === name);
        return found ? found.code : 'un';
    };

    // Pick 2 distractors that are not the top country
    const distractors = countryList
        .filter(c => c.name !== geoData.top_country)
        .sort(() => 0.5 - Math.random()) // Shuffle
        .slice(0, 2)
        .map(c => ({ name: c.name, code: c.code, correct: false }));

    // Create options array
    const countryOptions = [
        { name: geoData.top_country, code: geoData.country_code.toLowerCase(), correct: true },
        ...distractors
    ].sort(() => 0.5 - Math.random()); // Shuffle options

    // Analyze most active time of day
    const hours = projects.map(p => new Date(p.project.created_at).getHours());
    const avgHour = hours.length ? hours.reduce((a,b) => a+b, 0) / hours.length : 12;
    let timePersona = "Day Walker";
    let timeIcon = "☀️";
    if (avgHour < 6) { timePersona = "Night Owl"; timeIcon = "🦉"; }
    else if (avgHour < 12) { timePersona = "Early Bird"; timeIcon = "🐦"; }
    else if (avgHour > 20) { timePersona = "Midnight Coder"; timeIcon = "🌙"; }

    // 2. AI Analysis (using Websim LLM if available)
    let personality = "The Builder"; // Neutral default
    let personalityDesc = "You build cool stuff.";

    // Deterministic Fallback based on stats
    // We used merged projects for stats, but let's check global stats for Archetype consistency if available
    const likeToViewRatio = yearViews > 0 ? yearLikes / yearViews : 0;
    const avgViews = totalProjects > 0 ? yearViews / totalProjects : 0;

    // Adjusted logic to prevent "Tinkerer" spam and give more variety
    if (likeToViewRatio > 0.15 && yearLikes > 50) { 
        personality = "The Cult Leader"; 
        personalityDesc = "Small audience, massive devotion."; 
    } else if (totalProjects > 40) { 
        personality = "The Machine"; 
        personalityDesc = "Code. Sleep. Repeat."; 
    } else if (avgViews > 1000 && totalProjects > 3) {
        personality = "The Visionary";
        personalityDesc = "Quality over quantity.";
    } else if (yearViews > 10000) { 
        personality = "The Broadcaster"; 
        personalityDesc = "Your signals reach everywhere."; 
    } else if (totalProjects > 10) {
        personality = "The Explorer";
        personalityDesc = "Mapping the digital frontier.";
    } else if (yearLikes > 100) {
        personality = "The Rising Star";
        personalityDesc = "On the way to the top.";
    } else { 
        personality = "The Tinkerer"; 
        personalityDesc = "Crafting digital gems."; 
    }

    if (window.websim && window.websim.chat && projects.length > 0) {
         try {
            const projectTitles = projects.slice(0, 10).map(p => p.project.title).join(", ");
            const completion = await websim.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content: `You are a creative analyzer. Analyze these project titles and assign a fun 'Persona Archetype' (e.g. Glitch Witch, Prompt Engineer, Cyber Weaver, Logic Lord) and a short, witty one-sentence description. 
                        Respond ONLY with valid JSON.
                        Schema: { "archetype": string, "description": string }`
                    },
                    { role: "user", content: `User: ${username}. Projects: ${projectTitles}` }
                ],
                json: true
            });
            
            // Clean markdown if present
            let cleanContent = completion.content.replace(/```json/g, '').replace(/```/g, '').trim();
            const result = JSON.parse(cleanContent);
            
            if (result.archetype) personality = result.archetype;
            if (result.description) personalityDesc = result.description;
            
         } catch (e) { 
             console.warn("AI Gen failed, using deterministic fallback.", e); 
         }
    }

    // Update Header
    const realAvatarUrl = user.avatar_url || `https://images.websim.com/avatar/${user.username}`;
    document.getElementById('header-avatar').src = realAvatarUrl;
    document.getElementById('header-username').innerText = `@${user.username}`;

    // Helper to convert images to base64 with better error handling
    const toBase64 = async (url) => {
        if (!url) return 'logo.png';
        try {
            // Attempt standard fetch.
            const res = await fetch(url);
            if (!res.ok) throw new Error('Fetch failed');
            const blob = await res.blob();
            return new Promise(resolve => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.readAsDataURL(blob);
            });
        } catch(e) { 
            console.warn('CORS/Fetch error for', url, e);
            // Fallback for avatars that fail CORS to prevent broken images
            if (url.includes('avatar')) return 'logo.png'; 
            return url; 
        }
    };

    // Pre-fetch all assets for the card
    const [avatarBase64, flagBase64, logoBase64] = await Promise.all([
        toBase64(realAvatarUrl),
        toBase64(geoData.flag_url),
        toBase64('logo.png')
    ]);

    // 3. Define Slides
    // Added classes 'anim-enter', 'anim-delay-1', etc. for staggered CSS animations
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
            // SLIDE 2: ENGAGEMENT 2025
            color: '#00ff9d',
            html: `
                <p class="label anim-enter">The 2025 Expansion</p>
                <h2 class="anim-enter anim-delay-1">You gained</h2>
                <div class="big-stat anim-pop anim-delay-2">+${formatNum(followersGained)}</div>
                <p class="label anim-enter anim-delay-3">New Followers</p>
                <div style="height: 20px;"></div>
                <div class="anim-enter anim-delay-3" style="font-size:1.2rem; opacity:0.8;">Across <strong>${totalProjects}</strong> new projects</div>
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
        // NEW SLIDE: MONTH OF MOMENTUM
        {
            color: '#9b59b6',
            html: `
                <p class="label anim-enter">Peak Performance</p>
                <h2 class="anim-enter anim-delay-1">Your Month of<br>Momentum</h2>
                <div class="big-stat anim-pop anim-delay-2" style="font-size: 3.5rem; color: #fff;">${topMonth}</div>
                <div class="anim-enter anim-delay-3" style="background:rgba(255,255,255,0.1); padding:15px; border-radius:12px; display:inline-block; margin-top:10px;">
                    <div style="font-size:0.9rem; opacity:0.8;">${topMonthStats.count} Projects • ${formatNum(topMonthStats.likes)} Likes</div>
                    <div style="font-size:0.9rem; opacity:0.8; margin-top:5px;">${formatNum(topMonthStats.views)} Views</div>
                </div>
                <div class="anim-enter anim-delay-4" style="margin-top:20px; font-size:3rem;">🔥</div>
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
        },
        {
            // SLIDE 3: GLOBAL REACH (INTERACTIVE)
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
                    <p style="opacity:0.8; margin-top:10px;" class="anim-enter anim-delay-3">${geoData.percent}% of your plays come from here.</p>
                </div>
            `,
            onShow: () => {
                const guessPhase = document.getElementById('country-guess-phase');
                const resultPhase = document.getElementById('country-result-phase');
                
                // If already revealed (user came back to this slide), just show result and don't lock
                if (isCountryRevealed) {
                    guessPhase.style.display = 'none';
                    resultPhase.style.display = 'block';
                    return;
                }

                // First time: Enter Quiz Mode
                // Pause engine AND lock navigation
                engine.pause();
                engine.setLocked(true);
                
                guessPhase.style.display = 'block';
                resultPhase.style.display = 'none';
                
                const buttons = document.querySelectorAll('.country-opt-btn');
                buttons.forEach(btn => {
                    btn.onclick = (e) => {
                        e.stopPropagation(); // prevent propagation
                        
                        const isCorrect = btn.dataset.correct === 'true';
                        
                        // Visual Feedback
                        if (isCorrect) {
                            btn.style.background = '#00ff9d';
                            btn.style.borderColor = '#00ff9d';
                            btn.style.color = 'black';
                            confetti({ origin: { y: 0.6 }, colors: ['#00ff9d'] });

                            // Reveal after short delay
                            setTimeout(() => {
                                isCountryRevealed = true; // Mark as done

                                guessPhase.style.display = 'none';
                                resultPhase.style.display = 'block';
                                
                                // Re-trigger animations for result phase
                                const anims = resultPhase.querySelectorAll('.anim-enter, .anim-pop');
                                anims.forEach(el => {
                                    el.style.animation = 'none';
                                    el.offsetHeight; /* trigger reflow */
                                    el.style.animation = null; 
                                });
                                
                                // Resume engine and UNLOCK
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
        },
        {
            // SLIDE 5: MOST LIKED
            color: '#ff0055',
            html: mostLikedProject ? `
                <p class="label anim-enter">The Crowd Pleaser</p>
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
                <p class="anim-enter anim-delay-1">No likes recorded this year.</p>
            `,
            onShow: () => {
                if (!mostLikedProject) return;
                
                // Raining Hearts Animation - INTENSE
                const end = Date.now() + 3000;
                
                (function frame() {
                    confetti({
                        particleCount: 5,
                        angle: 270,
                        spread: 0,
                        origin: { x: Math.random(), y: -0.1 },
                        colors: ['#ff0055', '#ff0000', '#ffffff', '#ff69b4'],
                        shapes: ['circle', heartPath], 
                        scalar: 2.5,
                        gravity: 0.6,
                        drift: 0,
                        ticks: 300,
                        startVelocity: 15
                    });
                    
                    // Add some side bursts occasionally
                    if (Math.random() > 0.85) {
                         confetti({
                            particleCount: 15,
                            angle: 90,
                            spread: 90,
                            origin: { x: Math.random(), y: 0.5 },
                            colors: ['#ff0055'],
                            shapes: [heartPath],
                            scalar: 1.5,
                            gravity: 0.2
                        });
                    }

                    if (Date.now() < end) {
                        requestAnimationFrame(frame);
                    }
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
            // SLIDE 7: PERSONALITY (With Suspense)
            color: '#bd00ff',
            html: `
                <p class="label anim-enter">The AI Verdict</p>
                <p class="anim-enter anim-delay-1">Your 2025 Vibe Check</p>
                
                <div id="archetype-container" style="min-height: 200px; display:flex; flex-direction:column; justify-content:center; align-items:center;">
                    <h2 id="archetype-text" class="blur-reveal" style="font-size: 3rem; color: var(--secondary); margin-top:1.5rem; text-shadow:0 0 30px rgba(189,0,255,0.5);">Analyzing...</h2>
                    <p id="archetype-desc" class="blur-reveal" style="font-style:italic; margin-top:1.5rem; opacity:0; font-size:1.1rem;">"${personalityDesc}"</p>
                </div>
            `,
            onShow: () => {
                const titleEl = document.getElementById('archetype-text');
                const descEl = document.getElementById('archetype-desc');
                
                // Suspense Sequence
                const archetypes = ["Glitch Wizard", "Code Poet", "Logic Lord", "Pixel Artist", "Data Drifter", "Prompt Engineer"];
                let step = 0;
                
                const interval = setInterval(() => {
                    if (step < 10) {
                        titleEl.innerText = archetypes[step % archetypes.length];
                        step++;
                    } else {
                        clearInterval(interval);
                        // Reveal Final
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
                }, 100);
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
                            <img src="${avatarBase64}" class="card-avatar">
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
                                <div class="label">Top Country</div>
                                <div class="value" style="display:flex; align-items:center; gap:6px;">
                                    <img src="${flagBase64}" style="width:24px; border-radius:2px;"> ${geoData.country_code}
                                </div>
                            </div>
                            <div class="stat-item">
                                <div class="label">Total Views</div>
                                <div class="value">${formatNum(yearViews)}</div>
                            </div>
                            <div class="stat-item">
                                <div class="label">Total Likes</div>
                                <div class="value" style="color:var(--accent)">${formatNum(yearLikes)}</div>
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
                        // Small delay to ensure clean render state
                        await new Promise(r => setTimeout(r, 100));

                        const dataUrl = await toPng(card, {
                            cacheBust: true,
                            pixelRatio: 2,
                            backgroundColor: '#121212',
                            useCORS: true, 
                            style: {
                                transform: 'none', 
                                margin: '0'
                            }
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
    ];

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