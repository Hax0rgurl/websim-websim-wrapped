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
        const maxPages = 500; // Increased to cover very large accounts
        const seenIds = new Set();
        let consecutiveEmptyPages = 0;

        try {
            do {
                const params = new URLSearchParams({
                    limit: '50',
                    // Attempt to fetch all visibility types if supported by endpoint context
                    status: 'all', 
                    visibility: 'all'
                });
                if (cursor) params.append('after', cursor);

                // Add random param to prevent caching stale pagination states
                const cacheBustUrl = `${this.baseUrl}/users/${username}/projects?${params}&_=${Date.now()}`;
                
                const res = await fetch(cacheBustUrl);
                if (!res.ok) break;
                
                const json = await res.json();
                const data = json.projects?.data || [];
                
                // Robust cursor detection: check multiple common locations in Websim/JSONAPI responses
                const meta = json.projects?.meta;
                const nextCursor = meta?.end_cursor || meta?.next_cursor || meta?.cursor;
                
                if (data.length === 0) {
                    consecutiveEmptyPages++;
                    if (consecutiveEmptyPages > 2) break; // Stop if multiple empty pages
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
                
                // Update cursor
                cursor = nextCursor;
                page++;

                if (onProgress) onProgress(allProjects.length, page);
                
                // If we got no new projects and no cursor, we're done
                if (newCount === 0 && !cursor) break;
                
                // Rate limit niceness
                await new Promise(r => setTimeout(r, 50));

            } while (cursor && page < maxPages);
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