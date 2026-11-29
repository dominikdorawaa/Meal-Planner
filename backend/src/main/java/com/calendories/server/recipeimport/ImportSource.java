package com.calendories.server.recipeimport;

public record ImportSource(String text, byte[] image, String imageType) {

    public boolean hasImage() {
        return image != null;
    }
}
