/**
 * Wraps the Websim Metadata API provided in the prompt.
 * Handles graceful degradation if real auth isn't available.
 */
export class WebsimAPI {
    constructor() {
        this.baseUrl = '/api/v1'; 
        this.token = null; 
    }

    setToken(token) {
        this.token = token;
    }

    async _fetch(endpoint) {
        const headers = {
            'Content-Type': 'application/json'
        };
        if (this.token) {
            headers['Authorization'] = `Bearer ${this.token}`;
        }

        const res = await fetch(`${this.baseUrl}${endpoint}`, { headers });
        if (!res.ok) {
            throw new Error(`API Error: ${res.status}`);
        }
        return await res.json();
    }

    async getUser(username) {
        return await this._fetch(`/users/${username}`);
    }

    async getUserStats(username) {
        try {
            return await this._fetch(`/users/${username}/stats`);
        } catch (e) {
            return null; // Return null to indicate verified stats aren't available
        }
    }

    // Removed getBestProjects as we will fetch all projects to ensure accuracy
    
    async getUserProjects(username, onProgress) {
        let allProjects = [];
        let cursor = null;
        let page = 0;
        const maxPages = 500; 
        const seenIds = new Set();
        let consecutiveEmptyPages = 0;

        try {
            // Check if viewing own profile to use authenticated endpoint
            let currentUser = null;
            try {
                currentUser = await window.websim.getCurrentUser();
            } catch (e) {}
            
            const isOwnProfile = currentUser && currentUser.username === username;

            do {
                const params = new URLSearchParams({
                    limit: '100',
                    status: 'all', 
                    visibility: 'all',
                    include_drafts: 'true',
                    include_unlisted: 'true',
                    include_private: 'true'
                });
                if (cursor) params.append('after', cursor);

                // Use /me endpoint for own profile to ensure access to private projects
                const endpoint = isOwnProfile 
                    ? `${this.baseUrl}/users/me/projects?${params}&_=${Date.now()}`
                    : `${this.baseUrl}/users/${username}/projects?${params}&_=${Date.now()}`;
                
                const res = await fetch(endpoint, {
                    credentials: 'include',
                    headers: {
                        'Accept': 'application/json'
                    }
                });
                
                if (!res.ok) {
                    console.warn(`Fetch error page ${page}: ${res.status}`);
                    break;
                }
                
                const json = await res.json();
                const data = json.projects?.data || [];
                const meta = json.projects?.meta;
                const nextCursor = meta?.end_cursor || meta?.next_cursor || meta?.cursor;
                
                if (data.length === 0) {
                    consecutiveEmptyPages++;
                    if (consecutiveEmptyPages > 2) break; 
                } else {
                    consecutiveEmptyPages = 0;
                }
                
                let newCount = 0;
                data.forEach(p => {
                    const proj = p.project || p;
                    if (proj && proj.id && !seenIds.has(proj.id)) {
                        seenIds.add(proj.id);
                        allProjects.push(p);
                        newCount++;
                    }
                });
                
                cursor = nextCursor;
                page++;

                if (onProgress) onProgress(allProjects.length, page);
                
                // Wait briefly to avoid aggressive rate limiting, but keep it snappy
                await new Promise(r => setTimeout(r, 20));

                if (!cursor) break;

            } while (page < maxPages);
        } catch (e) {
            console.warn("Project fetch partial failure:", e);
        }
        
        return allProjects;
    }

    async getFollowerGrowth(username) {
        // No public API for growth history. Return null to enforce using real total counts only.
        return null;
    }

    async getAudienceGeo(username) {
        // No public API for audience geo. Return null to skip this section.
        return null;
    }

    async followUser(targetUsername) {
        try {
            const headers = {
                'Content-Type': 'application/json'
            };
            if (this.token) {
                headers['Authorization'] = `Bearer ${this.token}`;
            }
            
            const res = await fetch(`${this.baseUrl}/users/${targetUsername}/follow`, {
                method: 'POST',
                headers: headers
            });
            
            if (!res.ok) throw new Error("Follow failed");
            return await res.json();
        } catch (e) {
            console.warn(`Could not follow ${targetUsername}:`, e);
            return null;
        }
    }
}