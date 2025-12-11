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

    async getBestProjects(username, limit = 50) {
        try {
            const params = new URLSearchParams({
                posted: 'true',
                limit: limit.toString(),
                sort_by: 'likes' // Attempt to fetch most liked directly
            });
            const res = await this._fetch(`/users/${username}/projects?${params}`);
            return { projects: { data: res.projects?.data || [] } };
        } catch (e) {
            console.warn("Best projects fetch failed:", e);
            return { projects: { data: [] } };
        }
    }

    async getUserProjects(username, limit = 100, onProgress) {
        let allProjects = [];
        let cursor = null;
        let page = 0;
        const maxPages = 100; // Increased limit to capture all projects (up to 10k)

        try {
            do {
                const params = new URLSearchParams({
                    posted: 'true',
                    limit: limit.toString()
                });
                if (cursor) params.append('after', cursor);

                const res = await this._fetch(`/users/${username}/projects?${params}`);
                const data = res.projects?.data || [];
                
                if (data.length === 0) break;
                
                allProjects = allProjects.concat(data);
                cursor = res.projects?.meta?.end_cursor || res.projects?.meta?.next_cursor;
                page++;

                if (onProgress) onProgress(allProjects.length);

            } while (cursor && page < maxPages);
        } catch (e) {
            console.warn("Project fetch partial failure:", e);
        }
        
        return { projects: { data: allProjects } };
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