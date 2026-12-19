//! Strict data structures mirroring the JSON produced by `bw serve`.
//!
//! Every response from `bw serve` is wrapped in `{ "success": true, "data": ... }`
//! and list endpoints wrap the array once more: `{ "success": true, "data":
//! { "object": "list", "data": [ ... ] } }` (i.e. `res.data.data`).
//! String endpoints (`/generate`, `/object/totp/:id`) return
//! `{ "success": true, "data": { "object": "string", "data": "..." } }`.

use serde::{Deserialize, Serialize};

// ---------------------------------------------------------------------------
// Auth / status
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    #[serde(default)]
    pub server_url: Option<String>,
    #[serde(default)]
    pub last_sync: Option<String>,
    #[serde(default)]
    pub user_email: Option<String>,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub status: String, // "unauthenticated" | "locked" | "unlocked"
}

impl VaultStatus {
    pub fn unauthenticated() -> Self {
        Self {
            server_url: None,
            last_sync: None,
            user_email: None,
            user_id: None,
            status: "unauthenticated".to_string(),
        }
    }

    pub fn is_unauthenticated(&self) -> bool {
        self.status == "unauthenticated"
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResult {
    /// "unlocked" | "locked" | "two_factor_required"
    pub status: String,
    pub message: Option<String>,
    pub vault: Option<VaultStatus>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PinStatus {
    pub enabled: bool,
    pub attempts_left: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Versions {
    pub app: String,
    pub bw: Option<String>,
    pub tauri: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub vault: VaultStatus,
    pub settings: crate::settings::Settings,
    pub hello: HelloStatus,
    pub versions: Versions,
    pub data_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HelloStatus {
    pub available: bool,
    pub enabled: bool,
    pub has_credential: bool,
    pub reason: Option<String>,
}

// ---------------------------------------------------------------------------
// Envelope wrapping
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
pub struct ListData<T> {
    #[allow(dead_code)]
    #[serde(default)]
    pub object: Option<String>,
    #[serde(default)]
    pub data: Vec<T>,
}

#[derive(Debug, Deserialize)]
pub struct StringData {
    #[allow(dead_code)]
    #[serde(default)]
    pub object: Option<String>,
    #[serde(default)]
    pub data: String,
}

// ---------------------------------------------------------------------------
// Vault items
// ---------------------------------------------------------------------------

pub const TYPE_LOGIN: u8 = 1;
pub const TYPE_SECURE_NOTE: u8 = 2;
pub const TYPE_CARD: u8 = 3;
pub const TYPE_IDENTITY: u8 = 4;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoginUri {
    #[serde(default)]
    pub uri: Option<String>,
    #[serde(default)]
    pub r#match: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoginData {
    #[serde(default)]
    pub uris: Option<Vec<LoginUri>>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub totp: Option<String>,
    #[serde(default)]
    pub password_revision_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CardData {
    #[serde(default)]
    pub cardholder_name: Option<String>,
    #[serde(default)]
    pub brand: Option<String>,
    #[serde(default)]
    pub number: Option<String>,
    #[serde(default)]
    pub exp_month: Option<String>,
    #[serde(default)]
    pub exp_year: Option<String>,
    #[serde(default)]
    pub code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct IdentityData {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub first_name: Option<String>,
    #[serde(default)]
    pub middle_name: Option<String>,
    #[serde(default)]
    pub last_name: Option<String>,
    #[serde(default)]
    pub address1: Option<String>,
    #[serde(default)]
    pub address2: Option<String>,
    #[serde(default)]
    pub address3: Option<String>,
    #[serde(default)]
    pub city: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
    #[serde(default)]
    pub postal_code: Option<String>,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub company: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub ssn: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub passport_number: Option<String>,
    #[serde(default)]
    pub license_number: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecureNoteData {
    #[serde(default)]
    pub r#type: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CustomField {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub r#type: u8,
    #[serde(default)]
    pub linked_id: Option<u32>,
}

/// A decrypted vault item exactly as returned by `GET /list/object/items` and
/// `GET/POST/PUT /object/item`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultItem {
    #[serde(default)]
    pub object: Option<String>,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub organization_id: Option<String>,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub collection_ids: Option<Vec<String>>,
    #[serde(default)]
    pub r#type: u8,
    #[serde(default)]
    pub reprompt: Option<u8>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub login: Option<LoginData>,
    #[serde(default)]
    pub secure_note: Option<SecureNoteData>,
    #[serde(default)]
    pub card: Option<CardData>,
    #[serde(default)]
    pub identity: Option<IdentityData>,
    #[serde(default)]
    pub fields: Option<Vec<CustomField>>,
    #[serde(default)]
    pub attachments: Option<Vec<serde_json::Value>>,
    #[serde(default)]
    pub revision_date: Option<String>,
    #[serde(default)]
    pub creation_date: Option<String>,
    #[serde(default)]
    pub deleted_date: Option<String>,
    #[serde(default)]
    pub password_history: Option<Vec<serde_json::Value>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    #[serde(default)]
    pub object: Option<String>,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub revision_date: Option<String>,
}

// ---------------------------------------------------------------------------
// Create / update payload from the frontend
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginUriInput {
    #[serde(default)]
    pub uri: String,
    #[serde(default)]
    pub r#match: Option<u8>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginInput {
    #[serde(default)]
    pub uris: Vec<LoginUriInput>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub totp: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardInput {
    #[serde(default)]
    pub cardholder_name: Option<String>,
    #[serde(default)]
    pub brand: Option<String>,
    #[serde(default)]
    pub number: Option<String>,
    #[serde(default)]
    pub exp_month: Option<String>,
    #[serde(default)]
    pub exp_year: Option<String>,
    #[serde(default)]
    pub code: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityInput {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub first_name: Option<String>,
    #[serde(default)]
    pub middle_name: Option<String>,
    #[serde(default)]
    pub last_name: Option<String>,
    #[serde(default)]
    pub address1: Option<String>,
    #[serde(default)]
    pub address2: Option<String>,
    #[serde(default)]
    pub address3: Option<String>,
    #[serde(default)]
    pub city: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
    #[serde(default)]
    pub postal_code: Option<String>,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub company: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub ssn: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub passport_number: Option<String>,
    #[serde(default)]
    pub license_number: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldInput {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub r#type: u8,
    #[serde(default)]
    pub linked_id: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemInput {
    pub r#type: u8,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub organization_id: Option<String>,
    #[serde(default)]
    pub collection_ids: Option<Vec<String>>,
    #[serde(default)]
    pub reprompt: Option<u8>,
    #[serde(default)]
    pub login: Option<LoginInput>,
    #[serde(default)]
    pub card: Option<CardInput>,
    #[serde(default)]
    pub identity: Option<IdentityInput>,
    #[serde(default)]
    pub fields: Vec<FieldInput>,
}

fn non_empty(value: &Option<String>) -> Option<String> {
    value
        .as_ref()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn merge_object(target: &mut serde_json::Value, patch: serde_json::Value) {
    match (target, patch) {
        (serde_json::Value::Object(dst), serde_json::Value::Object(src)) => {
            for (k, v) in src {
                dst.insert(k, v);
            }
        }
        (dst, p) => *dst = p,
    }
}

impl ItemInput {
    fn validate(&self) -> Result<(), crate::error::AppError> {
        if !(1..=4).contains(&self.r#type) {
            return Err(crate::error::AppError::new(
                "invalid_item",
                "Unsupported item type. Use 1 (Login), 2 (Secure note), 3 (Card) or 4 (Identity).",
            ));
        }
        if self.name.trim().is_empty() {
            return Err(crate::error::AppError::new(
                "invalid_item",
                "An item name is required.",
            ));
        }
        Ok(())
    }

    fn build_fields(&self) -> Vec<serde_json::Value> {
        self.fields
            .iter()
            .filter(|f| {
                f.r#type == 3
                    || !f.name.as_deref().unwrap_or("").trim().is_empty()
                    || !f.value.as_deref().unwrap_or("").trim().is_empty()
            })
            .map(|f| {
                serde_json::json!({
                    "name": f.name.clone().unwrap_or_default().trim(),
                    "value": if f.r#type == 3 {
                        serde_json::Value::Null
                    } else {
                        serde_json::Value::String(f.value.clone().unwrap_or_default())
                    },
                    "type": if f.r#type <= 3 { f.r#type } else { 0 },
                    "linkedId": if f.r#type == 3 { f.linked_id } else { None },
                })
            })
            .collect()
    }

    fn build_login(&self) -> Option<serde_json::Value> {
        if self.r#type != TYPE_LOGIN {
            return None;
        }
        let l = self.login.clone();
        let uris: Vec<serde_json::Value> = l
            .as_ref()
            .map(|l| {
                l.uris
                    .iter()
                    .filter_map(|u| {
                        let trimmed = u.uri.trim();
                        if trimmed.is_empty() {
                            None
                        } else {
                            Some(serde_json::json!({ "match": u.r#match, "uri": trimmed }))
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();
        Some(serde_json::json!({
            "uris": uris,
            "username": l.as_ref().and_then(|l| l.username.clone()).unwrap_or_default(),
            "password": l.as_ref().and_then(|l| l.password.clone()).unwrap_or_default(),
            "totp": l.as_ref().and_then(|l| non_empty(&l.totp)),
        }))
    }

    fn build_secure_note(&self) -> Option<serde_json::Value> {
        if self.r#type == TYPE_SECURE_NOTE {
            Some(serde_json::json!({ "type": 0 }))
        } else {
            None
        }
    }

    fn build_card(&self) -> Option<serde_json::Value> {
        if self.r#type != TYPE_CARD {
            return None;
        }
        let c = self.card.clone();
        Some(serde_json::json!({
            "cardholderName": c.as_ref().and_then(|c| c.cardholder_name.clone()).unwrap_or_default(),
            "brand": c.as_ref().and_then(|c| c.brand.clone()).unwrap_or_default(),
            "number": c.as_ref().and_then(|c| c.number.clone()).unwrap_or_default(),
            "expMonth": c.as_ref().and_then(|c| c.exp_month.clone()).unwrap_or_default(),
            "expYear": c.as_ref().and_then(|c| c.exp_year.clone()).unwrap_or_default(),
            "code": c.as_ref().and_then(|c| c.code.clone()).unwrap_or_default(),
        }))
    }

    fn build_identity(&self) -> Option<serde_json::Value> {
        if self.r#type != TYPE_IDENTITY {
            return None;
        }
        match self.identity.clone() {
            Some(i) => Some(serde_json::json!({
                "title": i.title.unwrap_or_default(),
                "firstName": i.first_name.unwrap_or_default(),
                "middleName": i.middle_name.unwrap_or_default(),
                "lastName": i.last_name.unwrap_or_default(),
                "address1": i.address1.unwrap_or_default(),
                "address2": i.address2.unwrap_or_default(),
                "address3": i.address3.unwrap_or_default(),
                "city": i.city.unwrap_or_default(),
                "state": i.state.unwrap_or_default(),
                "postalCode": i.postal_code.unwrap_or_default(),
                "country": i.country.unwrap_or_default(),
                "company": i.company.unwrap_or_default(),
                "email": i.email.unwrap_or_default(),
                "phone": i.phone.unwrap_or_default(),
                "ssn": i.ssn.unwrap_or_default(),
                "username": i.username.unwrap_or_default(),
                "passportNumber": i.passport_number.unwrap_or_default(),
                "licenseNumber": i.license_number.unwrap_or_default(),
            })),
            None => Some(serde_json::json!({})),
        }
    }

    /// Builds the `CipherExport` JSON document expected by `POST /object/item`.
    pub fn to_cipher_payload(&self) -> Result<serde_json::Value, crate::error::AppError> {
        self.validate()?;
        Ok(serde_json::json!({
            "organizationId": self.organization_id,
            "collectionIds": self.collection_ids,
            "folderId": self.folder_id,
            "type": self.r#type,
            "name": self.name.trim(),
            "notes": self.notes,
            "favorite": self.favorite,
            "reprompt": self.reprompt.unwrap_or(0),
            "fields": self.build_fields(),
            "login": self.build_login(),
            "secureNote": self.build_secure_note(),
            "card": self.build_card(),
            "identity": self.build_identity(),
        }))
    }

    /// Merges edited fields into an existing cipher fetched from `bw serve`,
    /// preserving `reprompt`, `collectionIds`, `attachments`, `passwordHistory`,
    /// `fido2Credentials`, and any other fields the UI does not edit.
    pub fn merge_into_cipher(&self, existing: &mut serde_json::Value) -> Result<(), crate::error::AppError> {
        self.validate()?;
        let obj = existing.as_object_mut().ok_or_else(|| {
            crate::error::AppError::new("bw_parse_error", "Existing item payload was not a JSON object.")
        })?;

        obj.insert("type".to_string(), serde_json::json!(self.r#type));
        obj.insert("name".to_string(), serde_json::json!(self.name.trim()));
        obj.insert("notes".to_string(), serde_json::json!(self.notes));
        obj.insert("favorite".to_string(), serde_json::json!(self.favorite));
        obj.insert("folderId".to_string(), serde_json::json!(self.folder_id));
        if self.organization_id.is_some() {
            obj.insert("organizationId".to_string(), serde_json::json!(self.organization_id));
        }
        if let Some(cols) = &self.collection_ids {
            obj.insert("collectionIds".to_string(), serde_json::json!(cols));
        }
        if let Some(reprompt) = self.reprompt {
            obj.insert("reprompt".to_string(), serde_json::json!(reprompt));
        }
        obj.insert("fields".to_string(), serde_json::Value::Array(self.build_fields()));

        match self.build_login() {
            Some(patch) => {
                let entry = obj.entry("login".to_string()).or_insert(serde_json::Value::Null);
                merge_object(entry, patch);
            }
            None => {
                obj.insert("login".to_string(), serde_json::Value::Null);
            }
        }
        match self.build_secure_note() {
            Some(patch) => {
                let entry = obj.entry("secureNote".to_string()).or_insert(serde_json::Value::Null);
                merge_object(entry, patch);
            }
            None => {
                obj.insert("secureNote".to_string(), serde_json::Value::Null);
            }
        }
        match self.build_card() {
            Some(patch) => {
                let entry = obj.entry("card".to_string()).or_insert(serde_json::Value::Null);
                merge_object(entry, patch);
            }
            None => {
                obj.insert("card".to_string(), serde_json::Value::Null);
            }
        }
        match self.build_identity() {
            Some(patch) => {
                let entry = obj.entry("identity".to_string()).or_insert(serde_json::Value::Null);
                merge_object(entry, patch);
            }
            None => {
                obj.insert("identity".to_string(), serde_json::Value::Null);
            }
        }

        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

fn d_len() -> u32 {
    18
}
fn d_true() -> bool {
    true
}
fn d_words() -> u32 {
    5
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateOptions {
    /// "password" (default) or "passphrase"
    #[serde(default)]
    pub kind: String,
    #[serde(default = "d_len")]
    pub length: u32,
    #[serde(default = "d_true")]
    pub uppercase: bool,
    #[serde(default = "d_true")]
    pub lowercase: bool,
    #[serde(default = "d_true")]
    pub number: bool,
    #[serde(default = "d_true")]
    pub special: bool,
    #[serde(default = "d_words")]
    pub words: u32,
    #[serde(default)]
    pub separator: String,
    #[serde(default)]
    pub capitalize: bool,
    #[serde(default)]
    pub include_number: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_preserves_security_and_server_fields() {
        let mut existing = serde_json::json!({
            "id": "item-1",
            "organizationId": "org-1",
            "collectionIds": ["col-a", "col-b"],
            "folderId": "folder-1",
            "type": 1,
            "name": "Old Name",
            "notes": "Old note",
            "favorite": false,
            "reprompt": 1,
            "attachments": [{"id": "att-1", "fileName": "key.pem"}],
            "passwordHistory": [{"password": "old", "lastUsedDate": "2025-01-01T00:00:00Z"}],
            "fields": [
                {"name": "LinkedUser", "value": null, "type": 3, "linkedId": 100}
            ],
            "login": {
                "uris": [{"match": 2, "uri": "https://example.com"}],
                "username": "alice",
                "password": "secret",
                "totp": null,
                "fido2Credentials": [{"credentialId": "cred-1"}]
            }
        });

        let input = ItemInput {
            r#type: 1,
            name: "New Name".to_string(),
            notes: Some("Updated note".to_string()),
            favorite: true,
            folder_id: Some("folder-1".to_string()),
            organization_id: None,
            collection_ids: None,
            reprompt: None,
            login: Some(LoginInput {
                uris: vec![LoginUriInput {
                    uri: "https://example.com".to_string(),
                    r#match: Some(2),
                }],
                username: Some("alice".to_string()),
                password: Some("new-secret".to_string()),
                totp: None,
            }),
            card: None,
            identity: None,
            fields: vec![FieldInput {
                name: Some("LinkedUser".to_string()),
                value: None,
                r#type: 3,
                linked_id: Some(100),
            }],
        };

        input.merge_into_cipher(&mut existing).expect("merge should succeed");

        assert_eq!(existing["name"], "New Name");
        assert_eq!(existing["favorite"], true);
        assert_eq!(existing["reprompt"], 1);
        assert_eq!(existing["organizationId"], "org-1");
        assert_eq!(existing["collectionIds"], serde_json::json!(["col-a", "col-b"]));
        assert_eq!(existing["attachments"][0]["id"], "att-1");
        assert_eq!(existing["passwordHistory"][0]["password"], "old");
        assert_eq!(existing["login"]["uris"][0]["match"], 2);
        assert_eq!(existing["login"]["fido2Credentials"][0]["credentialId"], "cred-1");
        assert_eq!(existing["fields"][0]["type"], 3);
        assert_eq!(existing["fields"][0]["linkedId"], 100);
    }
}
