import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

function getLoggedInUser() {
    try {
        const raw = localStorage.getItem("user") ?? localStorage.getItem("currentUser");
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const id = Number(parsed?.id ?? parsed?.user_id);
        if (!Number.isInteger(id) || id <= 0) return null;
        return { ...parsed, id };
    } catch {
        return null;
    }
}

function Groups() {
    const [currentUser, setCurrentUser] = useState(getLoggedInUser);
    const [groups, setGroups] = useState([]);
    const [loading, setLoading] = useState(() => Boolean(getLoggedInUser()));
    const [groupName, setGroupName] = useState("");
    const [memberInputs, setMemberInputs] = useState({});
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // Keep currentUser in sync if auth changes in another tab or window regains focus
    useEffect(() => {
        const syncUser = () => setCurrentUser(getLoggedInUser());
        window.addEventListener("storage", syncUser);
        window.addEventListener("focus", syncUser);
        return () => {
            window.removeEventListener("storage", syncUser);
            window.removeEventListener("focus", syncUser);
        };
    }, []);

    async function loadGroups(user = currentUser) {
        if (!user) {
            setGroups([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const data = await api.listGroups(user.id);
            setGroups(Array.isArray(data?.groups) ? data.groups : []);
        } catch (err) {
            console.error("Failed to load groups:", err);
            setError(err.message || "Failed to load groups.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        if (!currentUser) {
            setGroups([]);
            setLoading(false);
            return;
        }

        let active = true;
        setLoading(true);
        api.listGroups(currentUser.id)
            .then((data) => {
                if (!active) return;
                setGroups(Array.isArray(data?.groups) ? data.groups : []);
            })
            .catch((err) => {
                console.error("Failed to load groups:", err);
                if (active) setError(err.message || "Failed to load groups.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [currentUser]);

    async function handleCreateGroup(e) {
        e.preventDefault();
        setError("");
        setMessage("");

        if (!currentUser) {
            setError("Log in to create a group.");
            return;
        }
        if (!groupName.trim()) {
            setError("Enter a group name.");
            return;
        }

        setSubmitting(true);
        try {
            await api.createGroup({
                name: groupName.trim(),
                owner_id: currentUser.id,
            });
            setGroupName("");
            setMessage("Group created!");
            await loadGroups(currentUser);
        } catch (err) {
            setError(err.message || "Could not create group.");
        } finally {
            setSubmitting(false);
        }
    }

    function updateMemberInput(groupId, value) {
        setMemberInputs((prev) => ({
            ...prev,
            [groupId]: { query: value },
        }));
    }

    async function handleAddMember(e, groupId) {
        e.preventDefault();
        setError("");
        setMessage("");

        if (!currentUser) {
            setError("Log in to add group members.");
            return;
        }

        const currentInput = memberInputs[groupId] || { query: "" };
        const trimmed = currentInput.query.trim();
        if (!trimmed) {
            setError("Enter a user ID, email, or username.");
            return;
        }

        const isNumericId = /^\d+$/.test(trimmed);
        const isEmail = trimmed.includes("@");

        setSubmitting(true);
        try {
            await api.addGroupMember(groupId, {
                user_id: isNumericId ? Number(trimmed) : null,
                email: isEmail ? trimmed : null,
                username: !isNumericId && !isEmail ? trimmed : null,
                role: "member",
            });
            setMemberInputs((prev) => ({
                ...prev,
                [groupId]: { query: "" },
            }));
            setMessage("Member added to group!");
            await loadGroups(currentUser);
        } catch (err) {
            setError(err.message || "Could not add member.");
        } finally {
            setSubmitting(false);
        }
    }

    if (!currentUser) {
        return (
            <section className="library-page">
                <div className="library-heading">
                    <div>
                        <p className="library-eyebrow">STUDY & PLAY GROUPS</p>
                        <h1>Groups</h1>
                        <p className="library-description">
                            Create a group with other users and share puzzles directly into their collections.
                        </p>
                    </div>
                </div>

                <div className="card library-empty">
                    <h2>Sign in to manage groups</h2>
                    <p>Groups and shared collections require a signed-in account.</p>
                    <Link to="/login" className="btn">Log In or Sign Up</Link>
                </div>
            </section>
        );
    }

    return (
        <section className="library-page">
            <div className="library-heading">
                <div>
                    <p className="library-eyebrow">STUDY & PLAY GROUPS</p>
                    <h1>Groups</h1>
                    <p className="library-description">
                        Make a group, add members, and share puzzles straight into everyone&apos;s collection.
                    </p>
                </div>

                <Link to="/library" className="btn-hint">Back to Collection</Link>
            </div>

            <div className="guest-library-note" role="note">
                <p>
                    <strong>Signed in as {currentUser.username || currentUser.email}</strong>
                    <br />
                    Showing groups you own or belong to.
                </p>
            </div>

            <form className="card" onSubmit={handleCreateGroup}>
                <h2>Create a Group</h2>
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                        type="text"
                        placeholder="e.g. Capstone Study Group"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                    />
                    <button type="submit" className="btn" disabled={submitting}>
                        {submitting ? "Please wait..." : "Create Group"}
                    </button>
                </div>
            </form>

            {error && <p role="alert" className="feedback-wrong">{error}</p>}
            {message && <p className="feedback-correct">{message}</p>}

            <p className="library-count">
                Total: {groups.length} {groups.length === 1 ? "group" : "groups"}
            </p>

            {loading ? (
                <p>Loading groups...</p>
            ) : groups.length === 0 ? (
                <div className="card library-empty">
                    <h2>No groups yet</h2>
                    <p>Create a group above to start inviting members and sharing puzzles.</p>
                </div>
            ) : (
                <div className="library-grid">
                    {groups.map((group) => {
                        const gid = group.group_id ?? group.id;
                        const inputState = memberInputs[gid] || { query: "" };
                        const members = Array.isArray(group.members) ? group.members : [];

                        return (
                            <div className="card library-card" key={gid}>
                                <h2>{group.name}</h2>
                                <p className="library-date">Group ID: {gid}</p>

                                <p>
                                    <strong>Members ({members.length}):</strong>
                                </p>
                                {members.length === 0 ? (
                                    <p className="library-date">No members listed yet.</p>
                                ) : (
                                    <ul>
                                        {members.map((member) => (
                                            <li key={member.user_id}>
                                                {member.username || member.email || `User #${member.user_id}`}
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                <form
                                    onSubmit={(e) => handleAddMember(e, gid)}
                                    style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "12px" }}
                                >
                                    <input
                                        type="text"
                                        placeholder="User ID, email, or username"
                                        value={inputState.query}
                                        onChange={(e) => updateMemberInput(gid, e.target.value)}
                                    />
                                    <button type="submit" className="btn" disabled={submitting}>
                                        Add Member
                                    </button>
                                </form>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

export default Groups;