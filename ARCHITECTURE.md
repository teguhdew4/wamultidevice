# WhatsApp Multi-Device Gateway Architecture

## Overview

This document explains the architecture of a WhatsApp Multi-Device Gateway system built using **Baileys** (WebSocket-based WhatsApp API) and supporting multiple concurrent sessions.

---

## System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["📱 Client Applications"]
        WEB["Web Dashboard"]
        API_CLIENT["API Consumers"]
        WEBHOOK["Webhook Receivers"]
    end

    subgraph Gateway["🖥️ WhatsApp Gateway Server"]
        subgraph API_LAYER["API Layer"]
            REST["REST API<br/>(Express.js)"]
            WS_SERVER["WebSocket Server<br/>(Socket.IO)"]
        end
        
        subgraph CORE["Core Engine"]
            SESSION_MGR["Session Manager"]
            MSG_HANDLER["Message Handler"]
            QUEUE["Message Queue"]
            MEDIA_HANDLER["Media Handler"]
        end
        
        subgraph SESSIONS["Multi-Session Handler"]
            S1["Session 1<br/>+62xxx"]
            S2["Session 2<br/>+62yyy"]
            S3["Session N<br/>+62zzz"]
        end
    end

    subgraph Storage["💾 Data Storage"]
        AUTH_STORE["Auth State Store<br/>(Files/Redis/MongoDB)"]
        MSG_STORE["Message Store<br/>(MongoDB/PostgreSQL)"]
        MEDIA_STORE["Media Storage<br/>(Local/S3/MinIO)"]
    end

    subgraph WhatsApp["📲 WhatsApp Infrastructure"]
        WA_SERVERS["WhatsApp Web Servers<br/>(web.whatsapp.com)"]
    end

    %% Client Connections
    WEB <--> REST
    WEB <--> WS_SERVER
    API_CLIENT <--> REST
    WS_SERVER --> WEBHOOK

    %% API to Core
    REST <--> SESSION_MGR
    REST <--> MSG_HANDLER
    WS_SERVER <--> SESSION_MGR
    WS_SERVER <--> MSG_HANDLER

    %% Core to Sessions
    SESSION_MGR <--> S1
    SESSION_MGR <--> S2
    SESSION_MGR <--> S3
    MSG_HANDLER <--> QUEUE
    QUEUE <--> S1
    QUEUE <--> S2
    QUEUE <--> S3
    MEDIA_HANDLER <--> MSG_HANDLER

    %% Sessions to WhatsApp
    S1 <-.->|WebSocket| WA_SERVERS
    S2 <-.->|WebSocket| WA_SERVERS
    S3 <-.->|WebSocket| WA_SERVERS

    %% Storage Connections
    S1 <--> AUTH_STORE
    S2 <--> AUTH_STORE
    S3 <--> AUTH_STORE
    MSG_HANDLER <--> MSG_STORE
    MEDIA_HANDLER <--> MEDIA_STORE
```

---

## Connection Flow Diagram

```mermaid
sequenceDiagram
    participant Client
    participant Gateway
    participant SessionMgr as Session Manager
    participant Baileys
    participant WhatsApp as WhatsApp Server

    Client->>Gateway: POST /session/create
    Gateway->>SessionMgr: Initialize new session
    SessionMgr->>Baileys: makeWASocket()
    Baileys->>WhatsApp: WebSocket Connection
    WhatsApp-->>Baileys: Connection Established
    Baileys-->>Gateway: QR Code Generated
    Gateway-->>Client: WebSocket: qr event
    
    Note over Client: User scans QR Code
    
    WhatsApp-->>Baileys: Auth Success
    Baileys->>SessionMgr: Save Credentials
    SessionMgr-->>Gateway: connection.update: open
    Gateway-->>Client: WebSocket: connected event
    
    Note over Client,WhatsApp: Session is now active
```

---

## Message Flow Diagram

```mermaid
sequenceDiagram
    participant External as External User
    participant WhatsApp as WhatsApp Server
    participant Session as Baileys Session
    participant Handler as Message Handler
    participant Queue as Message Queue
    participant API as REST/WebSocket
    participant Client as Your Application

    Note over External,Client: Incoming Message Flow
    External->>WhatsApp: Send Message
    WhatsApp->>Session: messages.upsert event
    Session->>Handler: Process Message
    Handler->>API: Emit via WebSocket
    API->>Client: Real-time notification
    
    Note over External,Client: Outgoing Message Flow
    Client->>API: POST /message/send
    API->>Queue: Add to queue
    Queue->>Session: Process message
    Session->>WhatsApp: Send via WebSocket
    WhatsApp->>External: Deliver Message
    WhatsApp-->>Session: Message status update
    Session-->>API: message.sent event
    API-->>Client: Delivery confirmation
```

---

## Component Description

| Component | Technology | Responsibility |
|-----------|------------|----------------|
| **API Layer** | Express.js + Socket.IO | HTTP endpoints & real-time events |
| **Session Manager** | Custom + Baileys | Handle multiple WhatsApp connections |
| **Message Handler** | Custom | Process incoming/outgoing messages |
| **Message Queue** | Bull/BullMQ | Rate limiting & retry logic |
| **Auth Store** | File System/Redis | Store session credentials |
| **Message Store** | MongoDB/PostgreSQL | Message history & logs |
| **Media Storage** | Local/S3 | Images, videos, documents |

---

## Multi-Device Support Architecture

```mermaid
flowchart LR
    subgraph Server["Gateway Server"]
        SM["Session Manager"]
        
        subgraph Sessions["Active Sessions Pool"]
            D1["Device 1<br/>Business Account"]
            D2["Device 2<br/>Support Account"]
            D3["Device 3<br/>Marketing Account"]
        end
    end
    
    subgraph Features["Features per Session"]
        F1["✅ Independent Auth State"]
        F2["✅ Separate Message Queue"]
        F3["✅ Individual Rate Limits"]
        F4["✅ Isolated Error Handling"]
        F5["✅ Auto-Reconnection"]
    end
    
    SM --> D1
    SM --> D2
    SM --> D3
    
    D1 --> F1
    D2 --> F2
    D3 --> F3
```

---

## Key Features

### 1. **Multi-Session Management**
- Each WhatsApp number = 1 session
- Sessions are isolated and independently managed
- Auto-reconnection on disconnection

### 2. **Real-Time Events via WebSocket**
```javascript
// Events emitted to clients
socket.on('qr', data)              // QR code for authentication
socket.on('connection.update')      // Session status changes
socket.on('message', data)          // Incoming messages
socket.on('message.sent', data)     // Outgoing message status
socket.on('logged.out', data)       // Session logged out
```

### 3. **REST API Endpoints**
```
POST   /session/create     - Create new session
GET    /session/:id/status - Get session status
DELETE /session/:id        - Remove session
POST   /message/send       - Send message
POST   /message/send-media - Send media message
GET    /groups             - List groups
POST   /groups/create      - Create group
```

### 4. **Persistence**
- Session credentials stored for restart survival
- Message history for audit/search
- Media files for retrieval

---

## Technology Stack Recommendation

| Layer | Recommended Technology |
|-------|----------------------|
| **Runtime** | Node.js (v18+) |
| **WhatsApp Library** | [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys) |
| **Web Framework** | Express.js |
| **WebSocket** | Socket.IO |
| **Database** | MongoDB or PostgreSQL |
| **Queue** | BullMQ with Redis |
| **Auth Storage** | Multi-file or Redis |
| **Containerization** | Docker |

---

## Getting Started

```bash
# Initialize project
npm init -y

# Install dependencies
npm install @whiskeysockets/baileys express socket.io mongoose bullmq
npm install @hapi/boom pino qrcode-terminal
```

---

## Security Considerations

> [!CAUTION]
> - Never expose session credentials publicly
> - Implement rate limiting to avoid WhatsApp bans
> - Use authentication for API endpoints
> - Store sensitive data encrypted
> - Implement proper CORS policies

---

## References

- [Baileys Documentation](https://github.com/WhiskeySockets/Baileys)
- [Chatery WhatsApp API](https://github.com/farinchan/chatery_whatsapp) - Reference implementation
- [Socket.IO Documentation](https://socket.io/docs/)
