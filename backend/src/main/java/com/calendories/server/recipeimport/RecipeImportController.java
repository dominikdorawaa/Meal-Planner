package com.calendories.server.recipeimport;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/recipe-imports")
@RequiredArgsConstructor
public class RecipeImportController {

    private final RecipeImportService importService;

    @GetMapping("/quota")
    public ImportQuotaStatus quota(Authentication authentication) {
        return importService.quota(authentication.getName());
    }

    @PostMapping(consumes = "multipart/form-data")
    public RecipeImportResult importRecipes(@RequestParam(name = "files", required = false) List<MultipartFile> files,
                                            @RequestParam(name = "text", required = false) String text,
                                            Authentication authentication) {
        return importService.importRecipes(files, text, authentication.getName());
    }
}
