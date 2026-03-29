import Conf from 'conf';

export interface WorkflowyNode {
    id: string;
    name: string;
    note?: string;
    k?: number; // Backend order (priority)
    completedAt?: number | null;
    ch?: WorkflowyNode[]; // Children
}

/** Flat item as returned by /api/beta/list-all/ */
export interface WorkflowyFlatNode {
    id: string;
    name: string;               // node name
    note?: string | null;       // node note
    parent_id?: string | null;  // parent node id (null for root-level)
    priority?: number;          // sort order
    completed?: boolean;        // completion flag
    completedAt?: number | null;// completion timestamp
    createdAt?: number;         // creation timestamp
    modifiedAt?: number;        // last modified timestamp
}

export interface WorkflowyResponse {
    projectTreeData: {
        mainProjectTreeInfo: {
            rootProjectChildren: WorkflowyNode[];
        }
    }
}

const config = new Conf<{ apiKey: string }>({
    projectName: 'workflowycli'
});

// Base URL for V1 API (production endpoint)
// Base URL for V1 API (production endpoint)
const BASE_URL = "https://workflowy.com/api/v1";

class Semaphore {
    private permits: number;
    private queue: (() => void)[] = [];

    constructor(permits: number) {
        this.permits = permits;
    }

    async acquire() {
        if (this.permits > 0) {
            this.permits--;
            return;
        }
        await new Promise<void>(resolve => this.queue.push(resolve));
    }

    release() {
        this.permits++;
        if (this.queue.length > 0 && this.permits > 0) {
            this.permits--;
            const next = this.queue.shift();
            if (next) next();
        }
    }
}

// Global semaphore to limit concurrent requests across all client instances
const requestSemaphore = new Semaphore(2);

export class WorkflowyClient {
    private apiKey: string | undefined;
    private rateLimitUntil: number = 0; // Global circuit breaker for 429s

    constructor() {
        this.apiKey = config.get('apiKey');
    }

    setApiKey(key: string) {
        this.apiKey = key;
        config.set('apiKey', key);
    }

    getApiKey(): string | undefined {
        return this.apiKey;
    }

    private async request(endpoint: string, options: RequestInit = {}, retries = 3): Promise<any> {
        if (!this.apiKey) {
            throw new Error("API Key not found. Please log in first.");
        }

        // Circuit breaker: fail fast if we are currently rate limited
        if (Date.now() < this.rateLimitUntil) {
            const remaining = Math.ceil((this.rateLimitUntil - Date.now()) / 1000);
            throw new Error(`API Error: 429 Too Many Requests (Rate limited for ${remaining} more seconds)`);
        }

        // Acquire lock
        await requestSemaphore.acquire();
        let released = false;

        try {
            const url = `${BASE_URL}${endpoint}`;
            const headers = {
                "Authorization": `Bearer ${this.apiKey}`,
                "Content-Type": "application/json",
                ...options.headers,
            };

            const response = await fetch(url, { ...options, headers });

            if (response.status === 429) {
                if (retries > 0) {
                    const retryAfter = response.headers.get('Retry-After');
                    let delay = 1000;

                    if (retryAfter) {
                        const seconds = parseInt(retryAfter, 10);
                        if (!isNaN(seconds)) delay = seconds * 1000;
                    } else {
                        const baseDelay = Math.pow(2, 4 - retries) * 1000; // 2s, 4s, 8s
                        delay = baseDelay + Math.random() * 500;
                    }

                    // If delay is huge, don't wait — just break the circuit and fail fast
                    if (delay > 10000) {
                        this.rateLimitUntil = Date.now() + delay;
                        throw new Error(`API Error: 429 Too Many Requests (Rate limited, backoff too large)`);
                    }

                    requestSemaphore.release();
                    released = true;
                    await new Promise(resolve => setTimeout(resolve, delay));
                    return this.request(endpoint, options, retries - 1);
                } else {
                    // Exhausted retries, break circuit for 1 minute to protect API
                    this.rateLimitUntil = Date.now() + 60000;
                    throw new Error(`API Error: 429 Too Many Requests (Exhausted retries)`);
                }
            }

            if (!response.ok) {
                throw new Error(`API Error: ${response.status} ${response.statusText}`);
            }

            const text = await response.text();
            return text ? JSON.parse(text) : {};
        } finally {
            // Always release lock
            if (!released) {
                requestSemaphore.release();
            }
        }
    }

    /**
     * Fetches the children of a specific node.
     * If parentId is "None" or not provided, fetches root.
     */
    async getNodes(parentId: string = "None"): Promise<WorkflowyNode[]> {
        const url = `/nodes?parent_id=${parentId}`;
        const data = await this.request(url);
        if (process.env.WF_DEBUG) {
            console.error(`[DEBUG] getNodes(${parentId}) response keys:`, Object.keys(data));
        }
        return data.nodes || [];
    }

    /**
     * Fetches a specific node by ID.
     */
    async getNode(id: string): Promise<WorkflowyNode> {
        const url = `/nodes/${id}`;
        return await this.request(url);
    }

    async createNode(parentId: string, name: string, note?: string): Promise<WorkflowyNode> {
        // POST /api/v1/nodes
        const body: any = { parent_id: parentId, name };
        if (note) body.note = note;

        const data = await this.request('/nodes', {
            method: 'POST',
            body: JSON.stringify(body)
        });
        return data.node || data; // returns the new node
    }

    async updateNode(id: string, updates: Partial<WorkflowyNode>): Promise<WorkflowyNode> {
        // POST /api/v1/nodes/:id (Based on documentation summary)
        // Body: { name: "...", note: "..." }
        const data = await this.request(`/nodes/${id}`, {
            method: 'POST', // Doc summary said POST
            body: JSON.stringify(updates)
        });
        return data.node || data;
    }

    async deleteNode(id: string): Promise<void> {
        // DELETE /api/v1/nodes/:id
        await this.request(`/nodes/${id}`, {
            method: 'DELETE'
        });
    }

    async completeNode(id: string): Promise<void> {
        // POST /api/v1/nodes/:id/complete
        await this.request(`/nodes/${id}/complete`, {
            method: 'POST'
        });
    }

    async uncompleteNode(id: string): Promise<void> {
        // POST /api/v1/nodes/:id/uncomplete
        await this.request(`/nodes/${id}/uncomplete`, {
            method: 'POST'
        });
    }

    async moveNode(id: string, parentId: string, priority: number): Promise<WorkflowyNode> {
        // API Doc: POST /api/v1/nodes/:id/move
        // Parameters: parent_id, priority
        const data = await this.request(`/nodes/${id}/move`, {
            method: 'POST',
            body: JSON.stringify({ parent_id: parentId, priority })
        });
        return data.node || data;
    }

    /**
     * Fetches ALL nodes in a single API call via the beta list-all endpoint.
     * Rate-limited to 1 request/hour by Workflowy.
     * Returns a flat array; use buildTreeFromFlat() in sync.ts to convert to a tree.
     */
    async listAll(): Promise<WorkflowyFlatNode[]> {
        if (!this.apiKey) {
            throw new Error('API Key not found. Please log in first.');
        }
        const url = 'https://workflowy.com/api/beta/list-all/';
        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${this.apiKey}`,
            },
        });
        if (!response.ok) {
            throw new Error(`list-all API Error: ${response.status} ${response.statusText}`);
        }
        const data = await response.json() as any;
        // The response is either an array directly or wrapped in a key
        if (Array.isArray(data)) return data as WorkflowyFlatNode[];
        if (data.items && Array.isArray(data.items)) return data.items as WorkflowyFlatNode[];
        if (data.nodes && Array.isArray(data.nodes)) return data.nodes as WorkflowyFlatNode[];
        return [];
    }
}
