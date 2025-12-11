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
        const maxPages = 200; // Increased to cover large accounts (200 * 50 = 10k projects)
        const seenIds = new Set();

        try {
            do {
                const params = new URLSearchParams({
                    limit: '50', // Standard page size
                    // posted: 'true' // REMOVED: Fetch all projects including non-posted/published
                });
                if (cursor) params.append('after', cursor);

                const res = await this._fetch(`/users/${username}/projects?${params}`);
                const data = res.projects?.data || [];
                
                if (data.length === 0) break;
                
                let newCount = 0;
                data.forEach(p => {
                    const proj = p.project || p;
                    if (proj && proj.id && !seenIds.has(proj.id)) {
                        seenIds.add(proj.id);
                        allProjects.push(p);
                        newCount++;
                    }
                });
                
                cursor = res.projects?.meta?.end_cursor || res.projects?.meta?.next_cursor;
                page++;

                if (onProgress) onProgress(allProjects.length);
                
                // Safety break to prevent infinite loops if API returns duplicates
                if (newCount === 0) break;
                
                // Small delay to be polite to the API
                await new Promise(r => setTimeout(r, 20));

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